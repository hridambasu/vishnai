import type { EncryptedField } from '@vault/crypto';

import type { StorageAdapter } from './StorageAdapter.js';

export interface IPFSAdapterOptions {
  /** Pinata API JWT (Bearer token). */
  pinataJwt: string;
  /** Gateway used for reads. Defaults to the public Pinata gateway. */
  gatewayUrl?: string;
  /** Pinata API base URL. */
  apiUrl?: string;
  /** Existing `fieldId → CID` index, e.g. restored from {@link IPFSAdapter.exportIndex}. */
  index?: Record<string, string>;
  /** `fetch` implementation. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
}

const DEFAULT_API_URL = 'https://api.pinata.cloud';
const DEFAULT_GATEWAY_URL = 'https://gateway.pinata.cloud/ipfs/';

/**
 * Stores encrypted fields on IPFS through the Pinata pinning service.
 *
 * IPFS is content-addressed, so the adapter keeps a `fieldId → CID` index.
 * The index is held in memory; persist it with {@link exportIndex} (or anchor
 * the CIDs on-chain) to find the fields again later.
 */
export class IPFSAdapter implements StorageAdapter {
  readonly #jwt: string;
  readonly #apiUrl: string;
  readonly #gatewayUrl: string;
  readonly #fetch: typeof fetch;
  readonly #index: Map<string, string>;

  constructor(options: IPFSAdapterOptions) {
    this.#jwt = options.pinataJwt;
    this.#apiUrl = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
    const gateway = options.gatewayUrl ?? DEFAULT_GATEWAY_URL;
    this.#gatewayUrl = gateway.endsWith('/') ? gateway : `${gateway}/`;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#index = new Map(Object.entries(options.index ?? {}));
  }

  async put(field: EncryptedField): Promise<void> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([JSON.stringify(field)], { type: 'application/json' }),
      `${field.field_id}.json`
    );
    form.append('pinataMetadata', JSON.stringify({ name: `vault-field:${field.field_id}` }));

    const response = await this.#api('/pinning/pinFileToIPFS', { method: 'POST', body: form });
    const result = (await response.json()) as { IpfsHash?: unknown };
    if (typeof result.IpfsHash !== 'string') {
      throw new Error('Pinata response did not include an IPFS hash');
    }

    const previous = this.#index.get(field.field_id);
    this.#index.set(field.field_id, result.IpfsHash);
    if (previous !== undefined && previous !== result.IpfsHash) {
      await this.#unpin(previous);
    }
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    const cid = this.#index.get(fieldId);
    if (cid === undefined) return null;

    const response = await this.#fetch(`${this.#gatewayUrl}${cid}`);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch ${cid} from IPFS: ${response.status} ${response.statusText}`
      );
    }
    const field = (await response.json()) as EncryptedField;
    if (field.field_id !== fieldId) {
      throw new Error(`CID ${cid} does not contain field "${fieldId}"`);
    }
    return field;
  }

  async delete(fieldId: string): Promise<void> {
    const cid = this.#index.get(fieldId);
    if (cid === undefined) return;
    await this.#unpin(cid);
    this.#index.delete(fieldId);
  }

  async list(): Promise<string[]> {
    return [...this.#index.keys()];
  }

  /** Returns the CID for a field, or `null`. */
  getCID(fieldId: string): string | null {
    return this.#index.get(fieldId) ?? null;
  }

  /** Records the CID of a field pinned elsewhere. */
  setCID(fieldId: string, cid: string): void {
    this.#index.set(fieldId, cid);
  }

  /** Returns a copy of the `fieldId → CID` index for persistence. */
  exportIndex(): Record<string, string> {
    return Object.fromEntries(this.#index);
  }

  async #unpin(cid: string): Promise<void> {
    await this.#api(`/pinning/unpin/${encodeURIComponent(cid)}`, { method: 'DELETE' });
  }

  async #api(path: string, init: RequestInit): Promise<Response> {
    const response = await this.#fetch(`${this.#apiUrl}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${this.#jwt}` }
    });
    if (!response.ok) {
      throw new Error(`Pinata request ${path} failed: ${response.status} ${response.statusText}`);
    }
    return response;
  }
}
