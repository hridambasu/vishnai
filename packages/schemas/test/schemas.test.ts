import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createEncryptedField,
  generateRootKey,
  generateSigningKeyPair,
  signClaim,
  type Claim,
  type EncryptedField as CryptoEncryptedField
} from '@vault/crypto';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  createSchemaValidator,
  schemas,
  type DerivedClaim,
  type EncryptedField,
  type SchemaName
} from '../src/index.js';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const validator = createSchemaValidator();

async function example(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(packageDir, 'examples', file), 'utf8'));
}

function nameForFile(file: string): SchemaName {
  const entry = Object.entries(schemas).find(([, schema]) => schema.$id.endsWith(`/${file}`));
  if (entry === undefined) throw new Error(`No schema registered for ${file}`);
  return entry[0] as SchemaName;
}

describe('schema registry', () => {
  it('registers every schema file under a unique $id that matches its file name', async () => {
    const files = (await readdir(path.join(packageDir, 'src', 'schemas'))).sort();
    const ids = Object.values(schemas).map((s) => s.$id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.map((id) => id.split('/').pop()).sort()).toEqual(files);
  });

  it('has a valid example for every schema', async () => {
    const examples = await readdir(path.join(packageDir, 'examples'));
    for (const schemaFile of Object.values(schemas).map((s) => s.$id.split('/').pop()!)) {
      const exampleFile = schemaFile.replace('.schema.json', '.example.json');
      expect(examples).toContain(exampleFile);

      const result = validator.validate(nameForFile(schemaFile), await example(exampleFile));
      expect(result, exampleFile).toEqual({ valid: true, errors: [] });
    }
  });
});

describe('compatibility with @vault/crypto', () => {
  it('accepts encrypted fields and claims produced by the crypto package', async () => {
    const field = await createEncryptedField(
      await generateRootKey(),
      'dob',
      'identity.dob.v1',
      'x'
    );
    expect(validator.validate('encryptedField', field).valid).toBe(true);

    const { privateKey } = await generateSigningKeyPair();
    const claim = await signClaim(privateKey, {
      claim_id: 'adult',
      statement: 'age >= 18',
      value: true,
      issued_at: '2026-01-01T00:00:00.000Z',
      valid_until: '2026-01-02T00:00:00.000Z'
    });
    expect(validator.validate('derivedClaim', claim).valid).toBe(true);
  });

  it('generates types that match the crypto package types', () => {
    expectTypeOf<CryptoEncryptedField>().toEqualTypeOf<EncryptedField>();
    expectTypeOf<Claim>().toExtend<DerivedClaim>();
  });
});

describe('constraints', () => {
  it('rejects unknown properties and malformed commitments', async () => {
    const field = await example('encrypted-field.example.json');
    expect(validator.validate('encryptedField', { ...field, plaintext: 'oops' }).errors).toEqual([
      '/: must NOT have additional properties'
    ]);
    expect(validator.validate('encryptedField', { ...field, commitment: '0x1234' }).valid).toBe(
      false
    );
  });

  it('requires details for "yes" security answers', async () => {
    const page5 = await example('page-5-security-questions.example.json');
    const questions = page5.questions as Array<Record<string, unknown>>;
    const withoutDetails = {
      questions: questions.map(({ details: _details, ...rest }) => rest)
    };
    const result = validator.validate('securityQuestions', withoutDetails);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("/questions/1: must have required property 'details'");
  });

  it('checks formats and enumerations', async () => {
    const page1 = await example('page-1-application-registration.example.json');
    expect(
      validator.validate('applicationRegistration', { ...page1, nationality: 'GB' }).valid
    ).toBe(false);
    expect(
      validator.validate('applicationRegistration', {
        ...page1,
        expected_arrival_date: '15/09/2026'
      }).valid
    ).toBe(false);
    expect(
      validator.validate('applicationRegistration', { ...page1, application_id: 'not-a-uuid' })
        .valid
    ).toBe(false);

    const claim = await example('derived-claim.example.json');
    expect(validator.validate('derivedClaim', { ...claim, proof_type: 'trust-me' }).valid).toBe(
      false
    );

    const document = await example('uploaded-document.example.json');
    expect(validator.validate('uploadedDocument', { ...document, checksum: 'sha256' }).valid).toBe(
      false
    );
  });
});
