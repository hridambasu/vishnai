import { describe, expect, it } from 'vitest';

import {
  BN254_SCALAR_FIELD,
  poseidonHash,
  poseidonHashBytes,
  poseidonHashString,
  utf8Encode
} from '../src/index.js';

describe('Poseidon', () => {
  it('matches the circomlib test vector for [1, 2]', () => {
    expect(poseidonHash([1n, 2n])).toBe(
      0x115cc0f5e7d690413df64c6b9662e9cf2a3617f2743245519e19607a4417189an
    );
  });

  it('validates input count and range', () => {
    expect(() => poseidonHash([])).toThrow(RangeError);
    expect(() => poseidonHash(new Array<bigint>(17).fill(1n))).toThrow(RangeError);
    expect(() => poseidonHash([BN254_SCALAR_FIELD])).toThrow(RangeError);
    expect(() => poseidonHash([-1n])).toThrow(RangeError);
  });

  it('hashes strings to 32-byte field elements', () => {
    const digest = poseidonHashString('A12345678');
    expect(digest).toMatch(/^0x[0-9a-f]{64}$/);
    expect(BigInt(digest)).toBeLessThan(BN254_SCALAR_FIELD);
    expect(poseidonHashString('A12345678')).toBe(digest);
    expect(poseidonHashString('A12345679')).not.toBe(digest);
  });

  it('distinguishes trailing zero bytes', () => {
    expect(poseidonHashBytes(new Uint8Array([1]))).not.toBe(
      poseidonHashBytes(new Uint8Array([1, 0]))
    );
  });

  it('hashes long inputs', () => {
    const long = 'x'.repeat(31 * 40);
    expect(poseidonHashString(long)).not.toBe(poseidonHashString(`${long}y`));
    expect(poseidonHashBytes(utf8Encode(long))).toBeLessThan(BN254_SCALAR_FIELD);
  });

  it('hashes the empty string', () => {
    expect(poseidonHashString('')).toBe(`0x${poseidonHash([0n]).toString(16).padStart(64, '0')}`);
  });
});
