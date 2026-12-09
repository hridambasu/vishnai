import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsPlugin from 'ajv-formats';

import agentReview from './schemas/agent-review.schema.json' with { type: 'json' };
import applicationConfirmation from './schemas/application-confirmation.schema.json' with { type: 'json' };
import derivedClaim from './schemas/derived-claim.schema.json' with { type: 'json' };
import encryptedField from './schemas/encrypted-field.schema.json' with { type: 'json' };
import page1 from './schemas/page-1-application-registration.schema.json' with { type: 'json' };
import page2 from './schemas/page-2-applicant-details.schema.json' with { type: 'json' };
import page3 from './schemas/page-3-passport-details.schema.json' with { type: 'json' };
import page4 from './schemas/page-4-contact-details.schema.json' with { type: 'json' };
import page5 from './schemas/page-5-security-questions.schema.json' with { type: 'json' };
import uploadedDocument from './schemas/uploaded-document.schema.json' with { type: 'json' };

export type * from './generated/types.js';

/** Every schema, keyed by a short name. */
export const schemas = {
  encryptedField,
  applicationRegistration: page1,
  applicantDetails: page2,
  passportDetails: page3,
  contactDetails: page4,
  securityQuestions: page5,
  derivedClaim,
  uploadedDocument,
  applicationConfirmation,
  agentReview
} as const;

export type SchemaName = keyof typeof schemas;

export interface ValidationResult {
  valid: boolean;
  /** `instancePath: message` strings; empty when valid. */
  errors: string[];
}

export interface SchemaValidator {
  validate(name: SchemaName, data: unknown): ValidationResult;
}

// ajv-formats is CommonJS; under Node's ESM interop the plugin may sit on `.default`.
const addFormats = ((addFormatsPlugin as unknown as { default?: unknown }).default ??
  addFormatsPlugin) as unknown as (ajv: Ajv2020) => Ajv2020;

function formatErrors(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => `${e.instancePath || '/'}: ${e.message ?? 'is invalid'}`);
}

/** Creates an Ajv (draft 2020-12) validator with every schema registered. */
export function createSchemaValidator(): SchemaValidator {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const schema of Object.values(schemas)) {
    ajv.addSchema(schema);
  }

  const compiled = new Map<SchemaName, ValidateFunction>();
  return {
    validate(name, data) {
      let validate = compiled.get(name);
      if (validate === undefined) {
        validate = ajv.getSchema(schemas[name].$id);
        if (validate === undefined) throw new Error(`Schema not registered: ${name}`);
        compiled.set(name, validate);
      }
      const valid = validate(data) as boolean;
      return { valid, errors: valid ? [] : formatErrors(validate.errors) };
    }
  };
}
