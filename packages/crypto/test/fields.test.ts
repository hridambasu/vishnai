import { describe, expect, it } from 'vitest';

import {
  DecryptionError,
  IntegrityError,
  createEncryptedField,
  decryptField,
  encryptField,
  generateRootKey,
  generateRootKeyMaterial,
  importRootKey,
  openEncryptedField,
  verifyCommitment
} from '../src/index.js';

describe('field encryption', () => {
  it('round-trips a value', async () => {
    const rootKey = await generateRootKey();
    const payload = await encryptField(rootKey, 'passport_number', 'A12345678');
    await expect(decryptField(rootKey, 'passport_number', payload)).resolves.toBe('A12345678');
  });

  it('uses a fresh IV for every encryption', async () => {
    const rootKey = await generateRootKey();
    const a = await encryptField(rootKey, 'dob', '1990-01-01');
    const b = await encryptField(rootKey, 'dob', '1990-01-01');
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('derives keys deterministically from the same root key material', async () => {
    const material = generateRootKeyMaterial();
    const payload = await encryptField(await importRootKey(material), 'dob', '1990-01-01');
    await expect(decryptField(await importRootKey(material), 'dob', payload)).resolves.toBe(
      '1990-01-01'
    );
  });

  it('rejects a ciphertext opened under another field ID', async () => {
    const rootKey = await generateRootKey();
    const payload = await encryptField(rootKey, 'dob', '1990-01-01');
    await expect(decryptField(rootKey, 'email', payload)).rejects.toBeInstanceOf(DecryptionError);
  });

  it('rejects a ciphertext opened under another root key', async () => {
    const payload = await encryptField(await generateRootKey(), 'dob', '1990-01-01');
    await expect(decryptField(await generateRootKey(), 'dob', payload)).rejects.toBeInstanceOf(
      DecryptionError
    );
  });

  it('rejects mismatched associated data', async () => {
    const rootKey = await generateRootKey();
    const payload = await encryptField(rootKey, 'dob', '1990-01-01', 'v1');
    await expect(decryptField(rootKey, 'dob', payload, 'v2')).rejects.toBeInstanceOf(
      DecryptionError
    );
  });

  it('rejects malformed input', async () => {
    const rootKey = await generateRootKey();
    await expect(
      decryptField(rootKey, 'dob', { ciphertext: '%%%', iv: 'AAAA' })
    ).rejects.toBeInstanceOf(DecryptionError);
  });

  it('rejects an empty field ID', async () => {
    await expect(encryptField(await generateRootKey(), '', 'x')).rejects.toThrow(TypeError);
  });

  it('rejects root key material of the wrong length', async () => {
    await expect(importRootKey(new Uint8Array(16))).rejects.toThrow(RangeError);
  });
});

describe('encrypted fields', () => {
  it('seals value and salt and commits to them', async () => {
    const rootKey = await generateRootKey();
    const field = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');

    expect(field).toMatchObject({ field_id: 'dob', schema_version: 'identity.dob.v1' });
    expect(field.commitment).toMatch(/^0x[0-9a-f]{64}$/);
    expect(JSON.stringify(field)).not.toContain('1990-01-01');

    const opened = await openEncryptedField(rootKey, field);
    expect(opened.value).toBe('1990-01-01');
    expect(verifyCommitment(field.commitment, opened.value, opened.salt)).toBe(true);
  });

  it('produces different commitments for the same value', async () => {
    const rootKey = await generateRootKey();
    const a = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');
    const b = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');
    expect(a.commitment).not.toBe(b.commitment);
  });

  it('binds the schema version to the ciphertext', async () => {
    const rootKey = await generateRootKey();
    const field = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');
    await expect(
      openEncryptedField(rootKey, { ...field, schema_version: 'identity.dob.v2' })
    ).rejects.toBeInstanceOf(DecryptionError);
  });

  it('detects a replaced commitment', async () => {
    const rootKey = await generateRootKey();
    const field = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');
    const other = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1991-01-01');
    await expect(
      openEncryptedField(rootKey, { ...field, commitment: other.commitment })
    ).rejects.toBeInstanceOf(IntegrityError);
  });

  it('records the creation time', async () => {
    const now = new Date('2026-01-02T03:04:05.000Z');
    const field = await createEncryptedField(await generateRootKey(), 'dob', 'v1', 'x', { now });
    expect(field.created_at).toBe('2026-01-02T03:04:05.000Z');
  });
});
