import 'fake-indexeddb/auto';

import { createEncryptedField, generateRootKey, type EncryptedField } from '@vault/crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { IPFSAdapter, IndexedDBAdapter, MemoryAdapter, type StorageAdapter } from '../src/index.js';

let fieldA: EncryptedField;
let fieldB: EncryptedField;

beforeAll(async () => {
  const rootKey = await generateRootKey();
  fieldA = await createEncryptedField(rootKey, 'a', 'test.v1', 'alpha');
  fieldB = await createEncryptedField(rootKey, 'b', 'test.v1', 'beta');
});

function adapterContract(name: string, create: () => StorageAdapter) {
  describe(`${name} (StorageAdapter contract)`, () => {
    it('stores, lists, replaces and deletes fields', async () => {
      const adapter = create();
      await expect(adapter.get('a')).resolves.toBeNull();

      await adapter.put(fieldA);
      await adapter.put(fieldB);
      await expect(adapter.get('a')).resolves.toEqual(fieldA);
      await expect(adapter.list()).resolves.toEqual(expect.arrayContaining(['a', 'b']));

      const replacement = { ...fieldA, created_at: '2030-01-01T00:00:00.000Z' };
      await adapter.put(replacement);
      await expect(adapter.get('a')).resolves.toEqual(replacement);

      await adapter.delete('a');
      await expect(adapter.get('a')).resolves.toBeNull();
      await expect(adapter.list()).resolves.toEqual(['b']);
      await adapter.delete('a');
    });
  });
}

adapterContract('MemoryAdapter', () => new MemoryAdapter());

let dbCounter = 0;
adapterContract(
  'IndexedDBAdapter',
  () => new IndexedDBAdapter({ dbName: `vault-test-${++dbCounter}` })
);

describe('MemoryAdapter', () => {
  it('isolates stored records from caller mutation', async () => {
    const adapter = new MemoryAdapter();
    const field = { ...fieldA };
    await adapter.put(field);
    field.ciphertext = 'mutated';
    expect((await adapter.get('a'))?.ciphertext).toBe(fieldA.ciphertext);
  });
});

describe('IndexedDBAdapter', () => {
  it('persists across connections', async () => {
    const first = new IndexedDBAdapter({ dbName: 'vault-persist' });
    await first.put(fieldA);
    await first.close();

    const second = new IndexedDBAdapter({ dbName: 'vault-persist' });
    await expect(second.get('a')).resolves.toEqual(fieldA);
    await second.close();
  });
});

/** Minimal in-memory stand-in for the Pinata API and an IPFS gateway. */
function fakePinata() {
  const pins = new Map<string, string>();
  let counter = 0;

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const headers = new Headers(init?.headers);

    if (url.hostname === 'gateway.example') {
      const body = pins.get(url.pathname.split('/').pop()!);
      return body === undefined
        ? new Response('not found', { status: 404, statusText: 'Not Found' })
        : new Response(body, { headers: { 'content-type': 'application/json' } });
    }

    if (headers.get('authorization') !== 'Bearer test-jwt') {
      return new Response('unauthorized', { status: 401, statusText: 'Unauthorized' });
    }
    if (url.pathname === '/pinning/pinFileToIPFS' && init?.method === 'POST') {
      const file = (init.body as FormData).get('file') as Blob;
      const cid = `bafy${++counter}`;
      pins.set(cid, await file.text());
      return Response.json({ IpfsHash: cid });
    }
    if (url.pathname.startsWith('/pinning/unpin/') && init?.method === 'DELETE') {
      pins.delete(url.pathname.split('/').pop()!);
      return new Response('OK');
    }
    return new Response('bad request', { status: 400, statusText: 'Bad Request' });
  });

  return { pins, fetch: fetchMock as unknown as typeof fetch };
}

adapterContract('IPFSAdapter', () => {
  const pinata = fakePinata();
  return new IPFSAdapter({
    pinataJwt: 'test-jwt',
    apiUrl: 'https://pinata.example',
    gatewayUrl: 'https://gateway.example/ipfs',
    fetch: pinata.fetch
  });
});

describe('IPFSAdapter', () => {
  const create = (pinata = fakePinata(), jwt = 'test-jwt', index?: Record<string, string>) => ({
    pinata,
    adapter: new IPFSAdapter({
      pinataJwt: jwt,
      apiUrl: 'https://pinata.example/',
      gatewayUrl: 'https://gateway.example/ipfs/',
      fetch: pinata.fetch,
      index
    })
  });

  it('pins fields and exposes their CIDs', async () => {
    const { adapter, pinata } = create();
    await adapter.put(fieldA);
    const cid = adapter.getCID('a');
    expect(cid).toMatch(/^bafy/);
    expect(JSON.parse(pinata.pins.get(cid!)!)).toEqual(fieldA);
    expect(adapter.exportIndex()).toEqual({ a: cid });
  });

  it('unpins the previous version when a field is replaced', async () => {
    const { adapter, pinata } = create();
    await adapter.put(fieldA);
    const first = adapter.getCID('a')!;
    await adapter.put({ ...fieldA, created_at: '2030-01-01T00:00:00.000Z' });
    expect(pinata.pins.has(first)).toBe(false);
    expect(pinata.pins.size).toBe(1);
  });

  it('restores from an exported index', async () => {
    const pinata = fakePinata();
    const { adapter } = create(pinata);
    await adapter.put(fieldA);

    const restored = create(pinata, 'test-jwt', adapter.exportIndex()).adapter;
    await expect(restored.get('a')).resolves.toEqual(fieldA);
  });

  it('rejects content that belongs to another field', async () => {
    const { adapter } = create();
    await adapter.put(fieldA);
    adapter.setCID('b', adapter.getCID('a')!);
    await expect(adapter.get('b')).rejects.toThrow(/does not contain field "b"/);
  });

  it('surfaces API errors', async () => {
    const { adapter } = create(fakePinata(), 'wrong-jwt');
    await expect(adapter.put(fieldA)).rejects.toThrow(/401/);
  });
});
