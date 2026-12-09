/**
 * Runs the form-filling agent against a sample vault with a real model.
 *
 *   cp .env.example .env   # set OPENAI_API_KEY (and optionally OPENAI_MODEL)
 *   pnpm build && pnpm example:agent
 */
import { ChatOpenAI } from '@langchain/openai';
import {
  ApplicationValidationError,
  VisaAgentOrchestrator,
  applicationIdToBytes32,
  commitApplicationPages
} from '@vault/agent';
import { generateRootKey, generateSigningKeyPair, issueConsent } from '@vault/crypto';
import { DataVault, MemoryAdapter } from '@vault/vault-client';

if (!process.env.OPENAI_API_KEY) {
  console.error('Set OPENAI_API_KEY (see .env.example) to run this example.');
  process.exit(1);
}

const owner = await generateSigningKeyPair();
const vault = new DataVault({
  rootKey: await generateRootKey(),
  storage: new MemoryAdapter(),
  consentPublicKey: owner.publicKey
});

// Sample applicant. Every value is encrypted on the way in.
const applicant: Record<string, string> = {
  surname: 'Doe',
  given_names: 'Jane',
  gender: 'female',
  dob: '1990-01-01',
  birth_city: 'London',
  birth_country: 'GBR',
  citizenship_id: 'GB-123456',
  nationality: 'GBR',
  passport_type: 'ordinary',
  passport_number: 'A12345678',
  passport_place_of_issue: 'London',
  passport_issue_date: '2021-01-02',
  passport_expiry_date: '2031-01-01',
  other_passport_held: 'no',
  email: 'jane@example.com',
  phone: '+442071234567',
  address: '1 High Street',
  city: 'London',
  country: 'GBR',
  postal_code: 'SW1A 1AA',
  security_answers: JSON.stringify({ arrested_convicted: 'no', refused_entry: 'no' })
};
for (const [fieldId, value] of Object.entries(applicant)) {
  await vault.putField(fieldId, `example.${fieldId}.v1`, value);
}

// The applicant approves access to these fields for 15 minutes.
const consent = await issueConsent(owner.privateKey, {
  fields: Object.keys(applicant),
  purpose: 'visa-application',
  ttlMs: 15 * 60 * 1000
});

const agent = new VisaAgentOrchestrator({
  vault,
  model: new ChatOpenAI({ model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini', temperature: 0 })
});

const arrival = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const applicationId = crypto.randomUUID();

try {
  const application = await agent.processApplication(consent, {
    applicationId,
    instructions: `I want an eTourist visa. I arrive at Delhi on ${arrival}.`
  });
  console.log(JSON.stringify(application, null, 2));

  console.log('\nOn-chain ID:', applicationIdToBytes32(applicationId));
  for (const { page, hash } of commitApplicationPages(application)) {
    console.log(`page ${page} commitment: ${hash}`);
  }
} catch (error) {
  if (error instanceof ApplicationValidationError) {
    console.error(error.message);
    process.exit(2);
  }
  throw error;
}
