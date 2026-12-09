/**
 * Byte/string conversions that work identically in browsers and Node.js
 * (no reliance on `Buffer`).
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

/** Encodes a string as UTF-8 bytes. */
export function utf8Encode(value: string): Uint8Array<ArrayBuffer> {
  return textEncoder.encode(value);
}

/** Decodes UTF-8 bytes, throwing on malformed input. */
export function utf8Decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

/** Encodes bytes as standard (padded) base64. */
export function bytesToBase64(bytes: Uint8Array): string {
  // Chunked to stay well below the engine's argument-count limit.
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/** Decodes standard base64. Throws `TypeError` on malformed input. */
export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  let binary: string;
  try {
    binary = atob(value);
  } catch (cause) {
    throw new TypeError('Invalid base64 string', { cause });
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Encodes bytes as lowercase hex, `0x`-prefixed by default. */
export function bytesToHex(bytes: Uint8Array, prefix = true): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return prefix ? `0x${hex}` : hex;
}

/** Decodes hex with or without a `0x` prefix. Throws `TypeError` on malformed input. */
export function hexToBytes(value: string): Uint8Array<ArrayBuffer> {
  const hex = value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value;
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new TypeError('Invalid hex string');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}
