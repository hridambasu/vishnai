import { describe, expect, it } from 'vitest';

import {
  exportPublicKey,
  generateSigningKeyPair,
  importPublicKey,
  issueConsent,
  signClaim,
  signMessage,
  verifyClaim,
  verifyConsent,
  verifyMessage,
  consentCovers,
  type UnsignedClaim
} from '../src/index.js';

describe('Ed25519 signatures', () => {
  it('signs and verifies messages', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const signature = await signMessage(privateKey, 'hello');
    await expect(verifyMessage(publicKey, 'hello', signature)).resolves.toBe(true);
    await expect(verifyMessage(publicKey, 'hello!', signature)).resolves.toBe(false);
    await expect(verifyMessage(publicKey, 'hello', 'not-base64!')).resolves.toBe(false);
  });

  it('round-trips public keys through hex', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const hex = await exportPublicKey(publicKey);
    expect(hex).toMatch(/^0x[0-9a-f]{64}$/);

    const imported = await importPublicKey(hex);
    const signature = await signMessage(privateKey, 'hello');
    await expect(verifyMessage(imported, 'hello', signature)).resolves.toBe(true);
  });

  it('rejects public keys of the wrong length', async () => {
    await expect(importPublicKey('0x1234')).rejects.toThrow(RangeError);
  });
});

describe('consent tokens', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  it('issues a signed, sorted, de-duplicated token', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const consent = await issueConsent(privateKey, {
      fields: ['passport_number', 'dob', 'dob'],
      purpose: 'visa-application',
      ttlMs: 60_000,
      now
    });

    expect(consent.fields).toEqual(['dob', 'passport_number']);
    expect(consent.expiresAt.toISOString()).toBe('2026-06-01T00:01:00.000Z');
    await expect(verifyConsent(publicKey, consent)).resolves.toBe(true);
  });

  it('does not depend on field order and does not mutate input', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const consent = await issueConsent(privateKey, { fields: ['a', 'b'], purpose: 'p', now });
    const reordered = { ...consent, fields: ['b', 'a'] };
    await expect(verifyConsent(publicKey, reordered)).resolves.toBe(true);
    expect(reordered.fields).toEqual(['b', 'a']);
  });

  it('detects tampering', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const consent = await issueConsent(privateKey, { fields: ['dob'], purpose: 'p', now });

    await expect(verifyConsent(publicKey, { ...consent, fields: ['dob', 'email'] })).resolves.toBe(
      false
    );
    await expect(verifyConsent(publicKey, { ...consent, purpose: 'other' })).resolves.toBe(false);
    await expect(
      verifyConsent(publicKey, { ...consent, expiresAt: new Date('2030-01-01T00:00:00Z') })
    ).resolves.toBe(false);
    await expect(
      verifyConsent(publicKey, { ...consent, expiresAt: new Date('invalid') })
    ).resolves.toBe(false);
  });

  it('rejects tokens signed by another key', async () => {
    const issuer = await generateSigningKeyPair();
    const other = await generateSigningKeyPair();
    const consent = await issueConsent(issuer.privateKey, { fields: ['dob'], purpose: 'p', now });
    await expect(verifyConsent(other.publicKey, consent)).resolves.toBe(false);
  });

  it('checks scope and expiry', async () => {
    const { privateKey } = await generateSigningKeyPair();
    const consent = await issueConsent(privateKey, {
      fields: ['dob'],
      purpose: 'p',
      ttlMs: 1000,
      now
    });
    expect(consentCovers(consent, 'dob', now)).toBe(true);
    expect(consentCovers(consent, 'email', now)).toBe(false);
    expect(consentCovers(consent, 'dob', new Date(now.getTime() + 1000))).toBe(false);
  });

  it('refuses to issue an empty token', async () => {
    const { privateKey } = await generateSigningKeyPair();
    await expect(issueConsent(privateKey, { fields: [], purpose: 'p' })).rejects.toThrow(TypeError);
  });
});

describe('claims', () => {
  const unsigned: UnsignedClaim = {
    claim_id: 'passport_valid_6_months',
    statement: 'expiry_date >= arrival + 6 months',
    value: true,
    issued_at: '2026-06-01T00:00:00.000Z',
    valid_until: '2026-06-02T00:00:00.000Z'
  };
  const during = new Date('2026-06-01T12:00:00Z');

  it('signs and verifies a claim', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const claim = await signClaim(privateKey, unsigned);
    expect(claim.proof_type).toBe('ed25519-signature');
    await expect(verifyClaim(publicKey, claim, during)).resolves.toBe(true);
  });

  it('rejects a flipped value', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const claim = await signClaim(privateKey, unsigned);
    await expect(verifyClaim(publicKey, { ...claim, value: false }, during)).resolves.toBe(false);
  });

  it('enforces the validity window', async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const claim = await signClaim(privateKey, unsigned);
    await expect(verifyClaim(publicKey, claim, new Date('2026-05-31T23:59:59Z'))).resolves.toBe(
      false
    );
    await expect(verifyClaim(publicKey, claim, new Date('2026-06-02T00:00:00Z'))).resolves.toBe(
      false
    );
  });
});
