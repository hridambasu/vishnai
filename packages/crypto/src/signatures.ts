/**
 * Ed25519 signing via WebCrypto.
 */
import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes, utf8Encode } from './encoding.js';

const ED25519 = 'Ed25519';
const PUBLIC_KEY_LENGTH = 32;

/** Generates an Ed25519 key pair. The private key is extractable so it can be persisted. */
export async function generateSigningKeyPair(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey({ name: ED25519 }, true, [
    'sign',
    'verify'
  ])) as CryptoKeyPair;
}

/** Exports an Ed25519 public key as `0x`-prefixed hex. */
export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', publicKey);
  return bytesToHex(new Uint8Array(raw));
}

/** Imports an Ed25519 public key from hex (with or without `0x`). */
export async function importPublicKey(hex: string): Promise<CryptoKey> {
  const bytes = hexToBytes(hex);
  if (bytes.length !== PUBLIC_KEY_LENGTH) {
    throw new RangeError(`Ed25519 public keys are ${PUBLIC_KEY_LENGTH} bytes`);
  }
  return crypto.subtle.importKey('raw', bytes, { name: ED25519 }, true, ['verify']);
}

/** Signs a UTF-8 message and returns a base64 signature. */
export async function signMessage(privateKey: CryptoKey, message: string): Promise<string> {
  const signature = await crypto.subtle.sign({ name: ED25519 }, privateKey, utf8Encode(message));
  return bytesToBase64(new Uint8Array(signature));
}

/** Verifies a base64 signature over a UTF-8 message. Malformed signatures return `false`. */
export async function verifyMessage(
  publicKey: CryptoKey,
  message: string,
  signature: string
): Promise<boolean> {
  let signatureBytes: Uint8Array<ArrayBuffer>;
  try {
    signatureBytes = base64ToBytes(signature);
  } catch {
    return false;
  }
  try {
    return await crypto.subtle.verify(
      { name: ED25519 },
      publicKey,
      signatureBytes,
      utf8Encode(message)
    );
  } catch {
    return false;
  }
}
