import { solidityPackedKeccak256, toUtf8Bytes } from 'ethers';
import { describe, expect, it } from 'vitest';

import {
  SALT_LENGTH,
  computeCommitmentHash,
  createCommitment,
  generateSalt,
  verifyCommitment
} from '../src/index.js';

const SALT = `0x${'ab'.repeat(SALT_LENGTH)}`;

describe('commitments', () => {
  it('matches keccak256(abi.encodePacked(bytes value, bytes32 salt))', () => {
    const expected = solidityPackedKeccak256(
      ['bytes', 'bytes32'],
      [toUtf8Bytes('A12345678'), SALT]
    );
    expect(computeCommitmentHash('A12345678', SALT)).toBe(expected);
  });

  it('handles non-ASCII values', () => {
    const value = 'Zoë Ångström 李';
    const expected = solidityPackedKeccak256(['bytes', 'bytes32'], [toUtf8Bytes(value), SALT]);
    expect(computeCommitmentHash(value, SALT)).toBe(expected);
  });

  it('generates 32-byte random salts', () => {
    const salt = generateSalt();
    expect(salt).toMatch(/^0x[0-9a-f]{64}$/);
    expect(generateSalt()).not.toBe(salt);
  });

  it('creates and verifies a commitment', () => {
    const commitment = createCommitment('1990-01-01');
    expect(verifyCommitment(commitment.hash, '1990-01-01', commitment.salt)).toBe(true);
    expect(verifyCommitment(commitment.hash, '1990-01-02', commitment.salt)).toBe(false);
    expect(verifyCommitment(commitment.hash, '1990-01-01', generateSalt())).toBe(false);
  });

  it('accepts upper-case hashes when verifying', () => {
    const { hash, salt } = createCommitment('x', SALT);
    expect(verifyCommitment(`0x${hash.slice(2).toUpperCase()}`, 'x', salt)).toBe(true);
  });

  it('rejects salts of the wrong length', () => {
    expect(() => computeCommitmentHash('x', '0x1234')).toThrow(RangeError);
    expect(verifyCommitment(createCommitment('x').hash, 'x', '0x1234')).toBe(false);
  });
});
