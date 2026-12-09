/**
 * Field-level authenticated encryption (AES-256-GCM).
 */
import { base64ToBytes, bytesToBase64, utf8Decode, utf8Encode } from './encoding.js';
import { DecryptionError } from './errors.js';
import { deriveFieldKey } from './keys.js';

/** Length of the AES-GCM nonce in bytes (96 bits, as recommended by NIST SP 800-38D). */
export const IV_LENGTH = 12;

/** Base64-encoded AES-GCM output. `ciphertext` includes the 128-bit tag. */
export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
}

/**
 * Encrypts `plaintext` under the key derived for `fieldId`.
 *
 * @param associatedData Optional context that is authenticated but not
 *   encrypted. The same value must be supplied to {@link decryptField}.
 */
export async function encryptField(
  rootKey: CryptoKey,
  fieldId: string,
  plaintext: string,
  associatedData?: string
): Promise<EncryptedPayload> {
  const key = await deriveFieldKey(rootKey, fieldId);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      ...(associatedData === undefined ? {} : { additionalData: utf8Encode(associatedData) })
    },
    key,
    utf8Encode(plaintext)
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv)
  };
}

/**
 * Decrypts a payload produced by {@link encryptField}.
 *
 * @throws {DecryptionError} if the key, field ID, associated data or
 *   ciphertext do not match.
 */
export async function decryptField(
  rootKey: CryptoKey,
  fieldId: string,
  payload: EncryptedPayload,
  associatedData?: string
): Promise<string> {
  const key = await deriveFieldKey(rootKey, fieldId);

  let iv: Uint8Array<ArrayBuffer>;
  let ciphertext: Uint8Array<ArrayBuffer>;
  try {
    iv = base64ToBytes(payload.iv);
    ciphertext = base64ToBytes(payload.ciphertext);
  } catch (cause) {
    throw new DecryptionError(`Malformed ciphertext for field "${fieldId}"`, { cause });
  }
  if (iv.length !== IV_LENGTH) {
    throw new DecryptionError(`Invalid IV length for field "${fieldId}"`);
  }

  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        ...(associatedData === undefined ? {} : { additionalData: utf8Encode(associatedData) })
      },
      key,
      ciphertext
    );
  } catch (cause) {
    throw new DecryptionError(`Unable to decrypt field "${fieldId}"`, { cause });
  }

  return utf8Decode(new Uint8Array(decrypted));
}
