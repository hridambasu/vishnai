import { generateRootKey, generateSigningKeyPair, issueConsent } from '@vault/crypto';
import { DataVault, MemoryAdapter } from '@vault/vault-client';

import type { ApplicationOutput } from '../src/index.js';

export const NOW = new Date('2026-06-01T00:00:00Z');
export const APPLICATION_ID = '3f1c2b8e-4d5a-4c6b-9e7f-8a9b0c1d2e3f';

export const APPLICANT = {
  surname: 'Doe',
  given_names: 'Jane',
  gender: 'female',
  dob: '1990-01-01',
  birth_city: 'London',
  birth_country: 'GBR',
  citizenship_id: 'GB-123456',
  passport_number: 'A12345678',
  passport_place_of_issue: 'London',
  passport_issue_date: '2021-01-02',
  passport_expiry_date: '2031-01-01',
  email: 'jane@example.com',
  phone: '+442071234567',
  address: '1 High Street',
  city: 'London',
  country: 'GBR',
  postal_code: 'SW1A 1AA',
  religion: 'none'
} as const;

/** A vault holding {@link APPLICANT}, plus a consent token for everything except religion. */
export async function makeVault() {
  const owner = await generateSigningKeyPair();
  const vault = new DataVault({
    rootKey: await generateRootKey(),
    storage: new MemoryAdapter(),
    consentPublicKey: owner.publicKey,
    now: () => NOW
  });
  for (const [fieldId, value] of Object.entries(APPLICANT)) {
    await vault.putField(fieldId, `test.${fieldId}.v1`, value);
  }
  const consent = await issueConsent(owner.privateKey, {
    fields: Object.keys(APPLICANT).filter((field) => field !== 'religion'),
    purpose: 'visa-application',
    ttlMs: 60 * 60 * 1000,
    now: NOW
  });
  return { vault, owner, consent };
}

export async function validApplication(vault: DataVault): Promise<ApplicationOutput> {
  return {
    page_1: {
      application_id: APPLICATION_ID,
      visa_service: 'eTourist',
      passport_type: 'ordinary',
      nationality: 'GBR',
      port_of_arrival: 'Delhi',
      expected_arrival_date: '2026-09-15',
      dob_commitment: await vault.getCommitment('dob'),
      email_commitment: await vault.getCommitment('email')
    },
    page_2: {
      surname: APPLICANT.surname,
      given_names: APPLICANT.given_names,
      gender: APPLICANT.gender,
      dob: APPLICANT.dob,
      birth_city: APPLICANT.birth_city,
      birth_country: APPLICANT.birth_country,
      citizenship_id: APPLICANT.citizenship_id
    },
    page_3: {
      passport_number: APPLICANT.passport_number,
      place_of_issue: APPLICANT.passport_place_of_issue,
      issue_date: APPLICANT.passport_issue_date,
      expiry_date: APPLICANT.passport_expiry_date,
      other_passport_held: false
    },
    page_4: {
      email: APPLICANT.email,
      phone: APPLICANT.phone,
      address: APPLICANT.address,
      city: APPLICANT.city,
      country: APPLICANT.country,
      postal_code: APPLICANT.postal_code
    },
    page_5: {
      questions: [
        { question_id: 'arrested_convicted', answer: 'no' },
        { question_id: 'refused_entry', answer: 'yes', details: 'Refused a transit visa in 2015.' }
      ]
    }
  };
}
