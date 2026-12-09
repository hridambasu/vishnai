import {
  generateRootKey,
  generateSigningKeyPair,
  issueConsent,
  verifyClaim,
  verifyCommitment
} from '@vault/crypto';
import { beforeEach, describe, expect, it } from 'vitest';

import { ConsentError, DataVault, FieldNotFoundError, MemoryAdapter } from '../src/index.js';

const NOW = new Date('2026-06-01T00:00:00Z');

describe('DataVault', () => {
  let owner: CryptoKeyPair;
  let storage: MemoryAdapter;
  let vault: DataVault;
  let clock: Date;

  beforeEach(async () => {
    owner = await generateSigningKeyPair();
    storage = new MemoryAdapter();
    clock = NOW;
    vault = new DataVault({
      rootKey: await generateRootKey(),
      storage,
      consentPublicKey: owner.publicKey,
      now: () => clock
    });
    await vault.putField('passport_number', 'passport.number.v1', 'A12345678');
    await vault.putField('dob', 'identity.dob.v1', '1990-01-01');
  });

  const consentFor = (fields: string[], ttlMs = 60_000) =>
    issueConsent(owner.privateKey, { fields, purpose: 'visa-application', ttlMs, now: NOW });

  it('stores only ciphertext', async () => {
    const stored = await storage.get('passport_number');
    expect(stored).not.toBeNull();
    expect(JSON.stringify(stored)).not.toContain('A12345678');
    expect(stored!.created_at).toBe(NOW.toISOString());
  });

  it('returns the stored record from putField', async () => {
    const field = await vault.putField('email', 'contact.email.v1', 'a@example.com');
    await expect(vault.getCommitment('email')).resolves.toBe(field.commitment);
  });

  it('reads a field with valid consent', async () => {
    const consent = await consentFor(['passport_number']);
    await expect(vault.getField('passport_number', consent)).resolves.toBe('A12345678');
  });

  it('refuses fields outside the consent scope', async () => {
    const consent = await consentFor(['passport_number']);
    await expect(vault.getField('dob', consent)).rejects.toMatchObject({
      name: 'ConsentError',
      reason: 'not-covered',
      fieldId: 'dob'
    });
  });

  it('refuses expired consent', async () => {
    const consent = await consentFor(['dob'], 1000);
    clock = new Date(NOW.getTime() + 1000);
    await expect(vault.getField('dob', consent)).rejects.toMatchObject({ reason: 'expired' });
  });

  it('refuses consent signed by someone else', async () => {
    const attacker = await generateSigningKeyPair();
    const consent = await issueConsent(attacker.privateKey, {
      fields: ['dob'],
      purpose: 'visa-application',
      now: NOW
    });
    await expect(vault.getField('dob', consent)).rejects.toMatchObject({
      reason: 'invalid-signature'
    });
  });

  it('refuses consent whose scope was widened after signing', async () => {
    const consent = await consentFor(['passport_number']);
    const widened = { ...consent, fields: [...consent.fields, 'dob'] };
    await expect(vault.getField('dob', widened)).rejects.toBeInstanceOf(ConsentError);
  });

  it('reports missing fields', async () => {
    const consent = await consentFor(['email']);
    await expect(vault.getField('email', consent)).rejects.toBeInstanceOf(FieldNotFoundError);
    await expect(vault.getCommitment('email')).rejects.toBeInstanceOf(FieldNotFoundError);
  });

  it('reveals a commitment opening', async () => {
    const consent = await consentFor(['dob']);
    const opened = await vault.revealField('dob', consent);
    expect(opened.value).toBe('1990-01-01');
    expect(opened.commitment).toBe(await vault.getCommitment('dob'));
    expect(verifyCommitment(opened.commitment, opened.value, opened.salt)).toBe(true);
  });

  it('exports encrypted records with consent', async () => {
    const consent = await consentFor(['dob']);
    const exported = await vault.exportField('dob', consent);
    expect(exported).toEqual(await storage.get('dob'));
    await expect(vault.exportField('passport_number', consent)).rejects.toBeInstanceOf(
      ConsentError
    );
  });

  it('lists, checks and deletes fields', async () => {
    await expect(vault.listFields()).resolves.toEqual(['passport_number', 'dob']);
    await expect(vault.hasField('dob')).resolves.toBe(true);
    await vault.deleteField('dob');
    await expect(vault.hasField('dob')).resolves.toBe(false);
    await vault.deleteField('dob');
  });

  describe('deriveClaim', () => {
    it('signs a claim computed from consented fields', async () => {
      await vault.putField('passport_expiry', 'passport.expiry.v1', '2031-01-01');
      const consent = await consentFor(['passport_expiry']);

      const claim = await vault.deriveClaim({
        claimId: 'passport_valid_6_months',
        statement: 'passport_expiry >= 2026-12-01',
        consent,
        signingKey: owner.privateKey,
        evaluate: async (read) => (await read('passport_expiry')) >= '2026-12-01'
      });

      expect(claim).toMatchObject({
        claim_id: 'passport_valid_6_months',
        value: true,
        issued_at: NOW.toISOString(),
        valid_until: '2026-06-02T00:00:00.000Z'
      });
      expect(JSON.stringify(claim)).not.toContain('2031-01-01');
      await expect(verifyClaim(owner.publicKey, claim, NOW)).resolves.toBe(true);
    });

    it('cannot read fields outside the consent', async () => {
      const consent = await consentFor(['passport_number']);
      await expect(
        vault.deriveClaim({
          claimId: 'adult',
          statement: 'age >= 18',
          consent,
          signingKey: owner.privateKey,
          evaluate: async (read) => (await read('dob')) < '2008-06-01'
        })
      ).rejects.toBeInstanceOf(ConsentError);
    });

    it('requires a boolean result', async () => {
      const consent = await consentFor(['dob']);
      await expect(
        vault.deriveClaim({
          claimId: 'bad',
          statement: 'bad',
          consent,
          signingKey: owner.privateKey,
          evaluate: (() => 'yes') as unknown as () => boolean
        })
      ).rejects.toThrow(TypeError);
    });
  });
});
