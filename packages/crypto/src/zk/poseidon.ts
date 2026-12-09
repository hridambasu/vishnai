/**
 * Poseidon hashing over the BN254 scalar field, compatible with circomlib's
 * `Poseidon(n)` template. Use it for commitments that will be opened inside a
 * zk-SNARK circuit, where keccak256 would be prohibitively expensive.
 */
import {
  poseidon1,
  poseidon10,
  poseidon11,
  poseidon12,
  poseidon13,
  poseidon14,
  poseidon15,
  poseidon16,
  poseidon2,
  poseidon3,
  poseidon4,
  poseidon5,
  poseidon6,
  poseidon7,
  poseidon8,
  poseidon9
} from 'poseidon-lite';

import { utf8Encode } from '../encoding.js';

/** Order of the BN254 scalar field. Every input must be smaller than this. */
export const BN254_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** Maximum number of inputs to a single Poseidon permutation. */
export const POSEIDON_MAX_INPUTS = 16;

/** Bytes packed into one field element (31 bytes always fit below the modulus). */
const BYTES_PER_ELEMENT = 31;

const HASHERS = [
  poseidon1,
  poseidon2,
  poseidon3,
  poseidon4,
  poseidon5,
  poseidon6,
  poseidon7,
  poseidon8,
  poseidon9,
  poseidon10,
  poseidon11,
  poseidon12,
  poseidon13,
  poseidon14,
  poseidon15,
  poseidon16
] as const;

/**
 * Poseidon hash of 1 to 16 field elements.
 *
 * @throws {RangeError} if the input count is out of range or an element is
 *   outside the BN254 scalar field.
 */
export function poseidonHash(inputs: readonly bigint[]): bigint {
  const hasher = HASHERS[inputs.length - 1];
  if (hasher === undefined) {
    throw new RangeError(`Poseidon takes 1 to ${POSEIDON_MAX_INPUTS} inputs, got ${inputs.length}`);
  }
  for (const input of inputs) {
    if (input < 0n || input >= BN254_SCALAR_FIELD) {
      throw new RangeError('Poseidon input is outside the BN254 scalar field');
    }
  }
  return hasher([...inputs]);
}

/**
 * Hashes arbitrary bytes.
 *
 * The bytes are split into big-endian 31-byte field elements and prefixed
 * with the byte length (so inputs that differ only in trailing zero bytes do
 * not collide). Up to 16 elements are hashed directly; longer inputs are
 * absorbed 15 elements at a time into a running digest.
 */
export function poseidonHashBytes(bytes: Uint8Array): bigint {
  const elements: bigint[] = [BigInt(bytes.length)];
  for (let offset = 0; offset < bytes.length; offset += BYTES_PER_ELEMENT) {
    let element = 0n;
    for (const byte of bytes.subarray(offset, offset + BYTES_PER_ELEMENT)) {
      element = (element << 8n) | BigInt(byte);
    }
    elements.push(element);
  }

  if (elements.length <= POSEIDON_MAX_INPUTS) {
    return poseidonHash(elements);
  }
  let digest = poseidonHash(elements.slice(0, POSEIDON_MAX_INPUTS));
  for (let i = POSEIDON_MAX_INPUTS; i < elements.length; i += POSEIDON_MAX_INPUTS - 1) {
    digest = poseidonHash([digest, ...elements.slice(i, i + POSEIDON_MAX_INPUTS - 1)]);
  }
  return digest;
}

/** Poseidon hash of a UTF-8 string, as a `0x`-prefixed 32-byte hex string. */
export function poseidonHashString(value: string): string {
  return `0x${poseidonHashBytes(utf8Encode(value)).toString(16).padStart(64, '0')}`;
}
