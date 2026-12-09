/**
 * Salted hash commitments, compatible with the on-chain verifiers.
 *
 *   commitment = keccak256(utf8(value) || salt)      salt: 32 random bytes
 *
 * This is exactly `keccak256(abi.encodePacked(bytes value, bytes32 salt))` in
 * Solidity, so `CommitReveal.verify` and `ApplicationRegistry.verifyPageReveal`
 * accept the same `(value, salt)` pair.
 *
 * The salt makes commitments hiding: a low-entropy value such as a date of
 * birth cannot be recovered by hashing candidate values.
 */
import { concat, keccak256 } from 'ethers';

import { bytesToHex, hexToBytes, utf8Encode } from './encoding.js';

/** Salt length in bytes. */
export const SALT_LENGTH = 32;

export interface Commitment {
  /** `0x`-prefixed keccak256 hash. Safe to publish. */
  hash: string;
  /** `0x`-prefixed 32-byte salt. Keep private until reveal. */
  salt: string;
}

/** Returns a new random 32-byte salt as a `0x`-prefixed hex string. */
export function generateSalt(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(SALT_LENGTH)));
}

function saltBytes(salt: string): Uint8Array {
  const bytes = hexToBytes(salt);
  if (bytes.length !== SALT_LENGTH) {
    throw new RangeError(`Salt must be ${SALT_LENGTH} bytes`);
  }
  return bytes;
}

/** Computes `keccak256(utf8(value) || salt)`. */
export function computeCommitmentHash(value: string, salt: string): string {
  return keccak256(concat([utf8Encode(value), saltBytes(salt)]));
}

/** Commits to `value` with a fresh random salt (or the one supplied). */
export function createCommitment(value: string, salt: string = generateSalt()): Commitment {
  return { hash: computeCommitmentHash(value, salt), salt: bytesToHex(saltBytes(salt)) };
}

/** Checks that `(value, salt)` opens `hash`. Malformed input returns `false`. */
export function verifyCommitment(hash: string, value: string, salt: string): boolean {
  try {
    return computeCommitmentHash(value, salt) === hash.toLowerCase();
  } catch {
    return false;
  }
}
