# @vault/schemas

JSON Schemas (draft 2020-12) for the vault and visa application data model, with generated TypeScript types, an Ajv validator and a validated example for every schema.

```ts
import { createSchemaValidator, type EncryptedField } from '@vault/schemas';

const validator = createSchemaValidator();
validator.validate('encryptedField', record); // { valid: boolean, errors: string[] }
```

| Name                      | File                                          |
| ------------------------- | --------------------------------------------- |
| `encryptedField`          | `encrypted-field.schema.json`                 |
| `applicationRegistration` | `page-1-application-registration.schema.json` |
| `applicantDetails`        | `page-2-applicant-details.schema.json`        |
| `passportDetails`         | `page-3-passport-details.schema.json`         |
| `contactDetails`          | `page-4-contact-details.schema.json`          |
| `securityQuestions`       | `page-5-security-questions.schema.json`       |
| `derivedClaim`            | `derived-claim.schema.json`                   |
| `uploadedDocument`        | `uploaded-document.schema.json`               |
| `applicationConfirmation` | `application-confirmation.schema.json`        |
| `agentReview`             | `agent-review.schema.json`                    |

The schemas live in [`src/schemas`](src/schemas) and examples in [`examples`](examples). Types are generated into `src/generated` by `pnpm generate` (run automatically by `pnpm build`). The tests check that the generated `EncryptedField` type is identical to the one in `@vault/crypto`.
