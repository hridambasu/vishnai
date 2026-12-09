import { describe, expect, it } from 'vitest';

import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes } from '../src/index.js';

describe('encoding', () => {
  it('round-trips base64, including large buffers', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(1024));
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);

    const large = new Uint8Array(300_000).map((_, i) => i % 256);
    expect(base64ToBytes(bytesToBase64(large))).toEqual(large);
  });

  it('round-trips hex', () => {
    const bytes = new Uint8Array([0, 1, 15, 16, 255]);
    expect(bytesToHex(bytes)).toBe('0x00010f10ff');
    expect(bytesToHex(bytes, false)).toBe('00010f10ff');
    expect(hexToBytes('0x00010f10ff')).toEqual(bytes);
    expect(hexToBytes('00010F10FF')).toEqual(bytes);
  });

  it('rejects malformed input', () => {
    expect(() => hexToBytes('0x123')).toThrow(TypeError);
    expect(() => hexToBytes('0xzz')).toThrow(TypeError);
    expect(() => base64ToBytes('***')).toThrow(TypeError);
  });
});
