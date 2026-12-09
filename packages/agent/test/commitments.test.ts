import { verifyCommitment } from '@vault/crypto';
import { describe, expect, it } from 'vitest';

import { applicationIdToBytes32, canonicalJson, commitApplicationPages } from '../src/index.js';
import { APPLICATION_ID, makeVault, validApplication } from './fixtures.js';

describe('canonicalJson', () => {
  it('sorts keys recursively and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: undefined } })).toBe(
      '{"a":{"d":[{"y":2,"z":1}]},"b":1}'
    );
  });

  it('is independent of key insertion order', () => {
    expect(canonicalJson({ x: 1, y: 2 })).toBe(canonicalJson({ y: 2, x: 1 }));
  });
});

describe('commitApplicationPages', () => {
  it('commits to each page with a fresh salt', async () => {
    const { vault } = await makeVault();
    const application = await validApplication(vault);
    const pages = commitApplicationPages(application);

    expect(pages.map((p) => p.page)).toEqual([1, 2, 3, 4, 5]);
    for (const { page, data, hash, salt } of pages) {
      expect(JSON.parse(data)).toEqual(application[`page_${page}`]);
      expect(verifyCommitment(hash, data, salt)).toBe(true);
    }
    expect(new Set(pages.map((p) => p.salt)).size).toBe(5);
  });
});

describe('applicationIdToBytes32', () => {
  it('left-pads the UUID to 32 bytes', () => {
    expect(applicationIdToBytes32(APPLICATION_ID)).toBe(
      '0x000000000000000000000000000000003f1c2b8e4d5a4c6b9e7f8a9b0c1d2e3f'
    );
  });

  it('rejects non-UUIDs', () => {
    expect(() => applicationIdToBytes32('not-a-uuid')).toThrow(TypeError);
  });
});
