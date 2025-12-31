/*
Encryption & Decryption (AES-256-GCM)
*/
import { deriveFieldKey } from './keys';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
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
    encoder.encode(value).buffer
  );

  return {
    ciphertext: base64(encrypted),
    iv: base64(iv.buffer)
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

