/*
Commit-Reveal Scheme for On-Chain Verification

This implements a cryptographic commit-reveal scheme where:
1. User commits to a value by publishing hash(value + salt)
2. Later, user reveals value + salt to prove commitment
3. On-chain contract verifies: keccak256(value + salt) == committed hash

Uses keccak256 for Ethereum/EVM compatibility.
*/

import { keccak256, toUtf8Bytes, concat, getBytes, hexlify } from 'ethers';

export interface Commitment {
  hash: string;      // keccak256(value + salt) as hex string
  salt: string;      // random 32 bytes as hex string
  timestamp: number; // Unix timestamp when committed
}

/**
 * Creates a commitment to a value
 * @param value - The value to commit to (plaintext string)
 * @returns Commitment object with hash, salt, and timestamp
 */
export function createCommitment(value: string): Commitment {
  // Generate random 32-byte salt
  const saltBytes = crypto.getRandomValues(new Uint8Array(32));
  const salt = hexlify(saltBytes);

  // Concatenate value and salt, then hash with keccak256
  const valueBytes = toUtf8Bytes(value);
  const combined = concat([valueBytes, saltBytes]);
  const hash = keccak256(combined);

  return {
    hash,
    salt,
    timestamp: Math.floor(Date.now() / 1000)
  };
}

/**
 * Creates a commitment with a pre-determined salt (for deterministic testing)
 * @param value - The value to commit to
 * @param salt - Pre-determined salt (hex string with 0x prefix)
 * @returns Commitment object
 */
export function createCommitmentWithSalt(value: string, salt: string): Commitment {
  const valueBytes = toUtf8Bytes(value);
  const saltBytes = getBytes(salt);
  
  const combined = concat([valueBytes, saltBytes]);
  const hash = keccak256(combined);

  return {
    hash,
    salt,
    timestamp: Math.floor(Date.now() / 1000)
  };
}

/**
 * Verifies a reveal matches the commitment
 * @param commitment - The original commitment
 * @param value - The revealed value
 * @returns true if the reveal matches the commitment
 */
export function verifyReveal(commitment: Commitment, value: string): boolean {
  const valueBytes = toUtf8Bytes(value);
  const saltBytes = getBytes(commitment.salt);
  
  const combined = concat([valueBytes, saltBytes]);
  const computedHash = keccak256(combined);

  return computedHash.toLowerCase() === commitment.hash.toLowerCase();
}

/**
 * Computes the commitment hash for a given value and salt
 * This is used on-chain to verify reveals
 * @param value - The revealed value
 * @param salt - The revealed salt (hex string with 0x prefix)
 * @returns The computed hash
 */
export function computeCommitmentHash(value: string, salt: string): string {
  const valueBytes = toUtf8Bytes(value);
  const saltBytes = getBytes(salt);
  
  const combined = concat([valueBytes, saltBytes]);
  return keccak256(combined);
}

