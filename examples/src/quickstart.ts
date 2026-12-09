/**
 * End-to-end tour of the vault, without an LLM or a blockchain:
 * encrypt fields, grant consent, read, reveal a commitment and derive a
 * signed claim.
 *
 *   pnpm build && pnpm example:quickstart
 */
import {
  exportPublicKey,
  generateRootKey,
  generateSigningKeyPair,
  issueConsent,
  verifyClaim,
  verifyCommitment
} from '@vault/crypto';
import { ConsentError, DataVault, MemoryAdapter } from '@vault/vault-client';

const step = (title: string) => console.log(`\n▸ ${title}`);

// 1. Keys. In an app the root key and the owner's signing key live in the
//    platform keystore (WebAuthn, Secure Enclave, a hardware wallet).
const rootKey = await generateRootKey();
const owner = await generateSigningKeyPair();
console.log('Owner public key:', await exportPublicKey(owner.publicKey));

// 2. A vault that only honours consent signed by the owner.
const storage = new MemoryAdapter();
const vault = new DataVault({ rootKey, storage, consentPublicKey: owner.publicKey });

step('Store fields');
await vault.putField('passport_number', 'passport.number.v1', 'A12345678');
await vault.putField('passport_expiry_date', 'passport.expiry_date.v1', '2031-01-01');
const dob = await vault.putField('dob', 'identity.dob.v1', '1990-01-01');
console.log('Stored record (what storage sees):', dob);

step('Read with consent');
const consent = await issueConsent(owner.privateKey, {
  fields: ['passport_number', 'dob', 'passport_expiry_date'],
  purpose: 'visa-application',
  ttlMs: 10 * 60 * 1000
});
console.log('passport_number =', await vault.getField('passport_number', consent));

step('Read outside the consent');
const narrow = await issueConsent(owner.privateKey, { fields: ['dob'], purpose: 'age-check' });
try {
  await vault.getField('passport_number', narrow);
} catch (error) {
  if (!(error instanceof ConsentError)) throw error;
  console.log('Refused:', error.message);
}

step('Reveal a commitment opening');
const opened = await vault.revealField('dob', consent);
console.log('commitment:', opened.commitment);
console.log(
  'opens with (value, salt)?',
  verifyCommitment(opened.commitment, opened.value, opened.salt)
);

step('Derive a signed claim instead of sharing the value');
const claim = await vault.deriveClaim({
  claimId: 'passport_valid_until_2027',
  statement: 'passport_expiry_date >= 2027-03-15',
  consent,
  signingKey: owner.privateKey,
  evaluate: async (read) => (await read('passport_expiry_date')) >= '2027-03-15'
});
console.log(claim);
console.log('claim verifies?', await verifyClaim(owner.publicKey, claim));
