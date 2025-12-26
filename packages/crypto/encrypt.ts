/*
Encryption & Decryption (AES-256-GCM)
*/
import { deriveFieldKey } from './keys.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64(buffer: ArrayBuffer): string {
  return Buffer.from(buffer).toString('base64');
}

function fromBase64(b64: string): ArrayBuffer {
  return Buffer.from(b64, 'base64');
}

export async function encryptField(
  rootKey: CryptoKey,
  fieldId: string,
  value: string
): Promise<{ ciphertext: string; iv: string }> {
  const key = await deriveFieldKey(rootKey, fieldId);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(value)
  );

  return {
    ciphertext: base64(encrypted),
    iv: base64(iv)
  };
}

export async function decryptField(
  rootKey: CryptoKey,
  fieldId: string,
  ciphertext: string,
  iv: string
): Promise<string> {
  const key = await deriveFieldKey(rootKey, fieldId);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(fromBase64(iv)) },
    key,
    fromBase64(ciphertext)
  );

  return decoder.decode(decrypted);
}
