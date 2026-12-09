/**
 * Turns a completed application into the per-page commitments expected by
 * `ApplicationRegistry.submitPageCommitment`.
 *
 * Each page is serialised as canonical JSON (sorted keys, no whitespace) and
 * committed with `keccak256(utf8(json) || salt)`. Keep the `data` and `salt`
 * private; reveal them to an authority, who can check them with
 * `ApplicationRegistry.verifyPageReveal`.
 */
import { createCommitment } from '@vault/crypto';

import { PAGE_NUMBERS, type ApplicationOutput, type PageNumber } from './schemas.js';

export interface PageCommitment {
  page: PageNumber;
  /** Canonical JSON of the page; the value being committed to. */
  data: string;
  /** `0x`-prefixed keccak256 commitment. */
  hash: string;
  /** `0x`-prefixed 32-byte salt. */
  salt: string;
}

/** Deterministic JSON: object keys sorted, `undefined` properties omitted. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, val: unknown) => {
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.entries(val as Record<string, unknown>)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      );
    }
    return val;
  });
}

/** Commits to every page of an application, each with a fresh salt. */
export function commitApplicationPages(application: ApplicationOutput): PageCommitment[] {
  return PAGE_NUMBERS.map((page) => {
    const data = canonicalJson(application[`page_${page}`]);
    const { hash, salt } = createCommitment(data);
    return { page, data, hash, salt };
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Encodes an application UUID as the `bytes32` ID used on-chain (left-padded). */
export function applicationIdToBytes32(applicationId: string): string {
  if (!UUID_PATTERN.test(applicationId)) {
    throw new TypeError(`Not a UUID: ${applicationId}`);
  }
  return `0x${applicationId.replaceAll('-', '').toLowerCase().padStart(64, '0')}`;
}
