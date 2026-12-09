/**
 * Key management.
 *
 * - One 256-bit root key per user. It never leaves the device; persist the raw
 *   material with a platform keystore (WebAuthn PRF, Secure Enclave/Keychain,
 *   a passkey-derived secret or a hardware wallet).
 * - Every field gets its own AES-256-GCM key, derived from the root key with
 *   HKDF-SHA-256 and the field ID as context, so compromising one field key
 *   does not expose any other field.
 */
import { utf8Encode } from './encoding.js';

/** Length of the root key material in bytes. */
export const ROOT_KEY_LENGTH = 32;

const HKDF_SALT = utf8Encode('vault-salt-v1');
const FIELD_KEY_INFO_PREFIX = 'vault-field:';

/** Generates fresh root key material. Store it securely; it cannot be recovered. */
export function generateRootKeyMaterial(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(ROOT_KEY_LENGTH));
}

/** Imports root key material as a non-extractable HKDF key. */
export async function importRootKey(material: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (material.length !== ROOT_KEY_LENGTH) {
    throw new RangeError(`Root key material must be ${ROOT_KEY_LENGTH} bytes`);
  }
  return crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveKey']);
}

/**
 * Generates a new random root key. Convenient for tests and ephemeral vaults;
 * use {@link generateRootKeyMaterial} + {@link importRootKey} when the key must
 * be persisted.
 */
export async function generateRootKey(): Promise<CryptoKey> {
  return importRootKey(generateRootKeyMaterial());
}

/** Derives the AES-256-GCM key for a single field. */
export async function deriveFieldKey(rootKey: CryptoKey, fieldId: string): Promise<CryptoKey> {
  if (fieldId.length === 0) {
    throw new TypeError('fieldId must not be empty');
  }
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: HKDF_SALT,
      info: utf8Encode(`${FIELD_KEY_INFO_PREFIX}${fieldId}`)
    },
    rootKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
