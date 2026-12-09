# @vault/agent

A LangChain agent that fills the five-page visa application from a consent-scoped view of the applicant's vault, validates its own work and returns schema-checked structured output.

## Example

```ts
import { ChatOpenAI } from '@langchain/openai';
import { VisaAgentOrchestrator, commitApplicationPages } from '@vault/agent';

const agent = new VisaAgentOrchestrator({
  vault, // a DataVault
  model: new ChatOpenAI({ model: 'gpt-4o-mini', temperature: 0 })
});

const application = await agent.processApplication(consent, {
  instructions: 'eTourist visa, arriving at Delhi on 2026-09-15.'
});
const pages = commitApplicationPages(application); // ready for ApplicationRegistry
```

Any LangChain chat model with tool calling works. `fillPage(n, consent)` fills a single page.

## What the agent can do

| Tool                   | Description                                                                |
| ---------------------- | -------------------------------------------------------------------------- |
| `vault_list_fields`    | Fields covered by the consent token.                                       |
| `vault_read_field`     | Reads one consented field.                                                 |
| `vault_get_commitment` | A field's commitment without its value (used for DOB and email on page 1). |
| `fill_form_page`       | Checks one page against its schema.                                        |
| `validate_application` | Checks the full application against schemas and business rules.            |

The vault tools are bound to the consent token of the run. Reads outside it return an error to the model rather than data.

## Validation

`validateApplication(application, options)` is also exported for direct use. It applies the Zod schemas and these rules:

- the expected arrival date is in the future;
- the applicant is at least `minimumAge` (default 18) on arrival;
- the passport was issued in the past and expires after it was issued;
- the passport is valid for `minimumPassportValidityMonths` (default 6) after arrival.

## Commitments

`commitApplicationPages` serialises each page as canonical JSON and commits to it with `keccak256(json ‖ salt)`. Keep `data` and `salt` private; give them to an authority, who checks them with `ApplicationRegistry.verifyPageReveal`. `applicationIdToBytes32` converts the application UUID to the on-chain ID.
