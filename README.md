# OnChain Visa Agent

Privacy-preserving, agent-assisted visa applications: an encrypted personal data vault, an AI agent that fills the forms from a consent-scoped view of that vault, and Ethereum contracts that anchor each application with salted commitments instead of personal data.

[![CI](https://github.com/hridambasu/onchain-v1/actions/workflows/ci.yml/badge.svg)](https://github.com/hridambasu/onchain-v1/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A522.10-339933)
![Solidity](https://img.shields.io/badge/solidity-0.8.28-363636)

Visa forms ask for some of the most sensitive data a person has: passport details, date of birth, travel history, security disclosures. This project explores a design in which:

- **the data stays encrypted on the applicant's device**, field by field, under keys that never leave it;
- **an AI agent fills the forms but can only read what the applicant approved**, for a limited time, through signed consent tokens;
- **only commitments go on-chain.** The registry records a salted hash of each form page, and an authority verifies the pages the applicant chooses to reveal to it.

> [!NOTE]
> This is a research prototype. It has not been audited and is not affiliated with any government or visa service. The form model follows the structure of the Indian e-Visa application.

## How it works

```mermaid
flowchart LR
    subgraph Device["Applicant device"]
        Vault["DataVault<br/>AES-256-GCM per field"]
        Keys["Root key + Ed25519 owner key"]
        Keys --> Vault
    end
    Storage[("Storage<br/>IndexedDB / IPFS")]
    subgraph Agent["Form-filling agent"]
        LLM["LangChain tool-calling agent"]
        Tools["vault tools<br/>(bound to one consent token)"]
        Check["schema + business-rule validation"]
        LLM --> Tools
        LLM --> Check
    end
    subgraph Chain["Ethereum"]
        Registry["ApplicationRegistry<br/>page commitments, lifecycle"]
        CR["CommitReveal<br/>field commitments"]
        Staking["AgentStaking + VisaToken"]
    end
    Authority(["Authority"])

    Vault -- "ciphertext + commitment" --> Storage
    Vault -- "signed consent" --> Tools
    Check -- "validated application" --> Commit["commitApplicationPages"]
    Commit -- "keccak256(page ‖ salt)" --> Registry
    Vault -. "field commitment" .-> CR
    Commit -. "page + salt, off-chain" .-> Authority
    Authority -- "verifyPageReveal / decide" --> Registry
```

1. The applicant's values are encrypted into `EncryptedField` records. Each record carries a commitment `keccak256(value ‖ salt)`; the salt is sealed inside the ciphertext.
2. The applicant signs a consent token naming the fields the agent may read, the purpose, and an expiry.
3. The agent fills the five form pages with tools bound to that token, checks its work with validation tools, and returns structured output that is validated again before it is accepted.
4. Each page is committed with a fresh salt and anchored in `ApplicationRegistry`. Page contents never go on-chain; an authority who receives a page and its salt off-chain checks it with `verifyPageReveal`.

See [docs/architecture.md](docs/architecture.md) for the full design, sequence diagrams and threat model.

## Packages

| Package                                        | Description                                                                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [`@vault/crypto`](packages/crypto)             | AES-256-GCM field encryption, HKDF key derivation, keccak256 commit-reveal, Ed25519 consent and claim signatures, Poseidon. |
| [`@vault/vault-client`](packages/vault-client) | `DataVault` SDK: consent-checked reads, commitment reveals, signed derived claims; memory, IndexedDB and IPFS storage.      |
| [`@vault/agent`](packages/agent)               | LangChain agent with consent-scoped vault tools, Zod output schemas, business-rule validation and page commitments.         |
| [`@vault/contracts`](packages/contracts)       | Solidity: `CommitReveal`, `ApplicationRegistry`, `VisaToken`, `AgentStaking`. Hardhat 3, Ignition deployment, Mocha tests.  |
| [`@vault/schemas`](packages/schemas)           | JSON Schemas (draft 2020-12) for the data model, generated TypeScript types, an Ajv validator and validated examples.       |
| [`examples`](examples)                         | Runnable quickstart (no LLM needed) and an end-to-end agent run.                                                            |

## Getting started

Requirements: Node.js 22.10 or later and pnpm 10 (`corepack enable` installs the version pinned in `package.json`).

```bash
git clone https://github.com/hridambasu/onchain-v1.git
cd onchain-v1
corepack enable
pnpm install
pnpm build
pnpm test
```

Then run the quickstart, which needs no API key or blockchain:

```bash
pnpm example:quickstart
```

To run the agent against a real model, copy `.env.example` to `.env`, set `OPENAI_API_KEY`, and run `pnpm example:agent`.

## Usage

### Store data and share it with consent

```ts
import { generateRootKey, generateSigningKeyPair, issueConsent } from '@vault/crypto';
import { DataVault, IndexedDBAdapter } from '@vault/vault-client';

const owner = await generateSigningKeyPair(); // the applicant's signing key
const vault = new DataVault({
  rootKey: await generateRootKey(),
  storage: new IndexedDBAdapter(),
  consentPublicKey: owner.publicKey // only consent signed by this key is honoured
});

await vault.putField('passport_number', 'passport.number.v1', 'A12345678');
await vault.putField('dob', 'identity.dob.v1', '1990-01-01');

const consent = await issueConsent(owner.privateKey, {
  fields: ['passport_number', 'dob'],
  purpose: 'visa-application',
  ttlMs: 15 * 60 * 1000
});

await vault.getField('passport_number', consent); // 'A12345678'
await vault.getField('email', consent); // throws ConsentError
```

Share a fact instead of the value with a signed claim:

```ts
const claim = await vault.deriveClaim({
  claimId: 'adult',
  statement: 'age >= 18 on 2026-09-15',
  consent,
  signingKey: owner.privateKey,
  evaluate: async (read) => (await read('dob')) <= '2008-09-15'
});
```

### Fill the application with the agent

The agent works with any LangChain chat model that supports tool calling.

```ts
import { ChatOpenAI } from '@langchain/openai';
import { VisaAgentOrchestrator, commitApplicationPages } from '@vault/agent';

const agent = new VisaAgentOrchestrator({ vault, model: new ChatOpenAI({ model: 'gpt-4o-mini' }) });

const application = await agent.processApplication(consent, {
  instructions: 'eTourist visa, arriving at Delhi on 2026-09-15.'
});
const pages = commitApplicationPages(application); // [{ page, data, hash, salt }, ...]
```

### Anchor it on-chain

```ts
import { applicationIdToBytes32 } from '@vault/agent';
import { toUtf8Bytes } from 'ethers';

// `registry` is an ethers Contract for ApplicationRegistry, connected to the applicant's wallet.
const id = applicationIdToBytes32(application.page_1.application_id);
await registry.createApplication(id, { value: await registry.applicationFee() });
await registry.submitPageCommitments(
  id,
  pages.map((p) => p.hash)
);
await registry.finalizeApplication(id);

// The authority, given page 3 and its salt off-chain:
await registry.verifyPageReveal(id, 3, toUtf8Bytes(pages[2].data), pages[2].salt); // true
```

Deploy the contracts to a local node with Hardhat Ignition:

```bash
pnpm --filter @vault/contracts node          # terminal 1
pnpm --filter @vault/contracts deploy:local  # terminal 2
```

## Security model

- **No plaintext at rest.** Storage adapters only see `EncryptedField` records. Each field has its own AES-256-GCM key derived from the root key with HKDF-SHA-256, and the schema version is bound to the ciphertext as associated data.
- **Hiding commitments.** Commitments are salted with 32 random bytes, so a low-entropy value such as a date of birth cannot be recovered by hashing guesses. The same `keccak256(value ‖ salt)` is checked on-chain.
- **Explicit, verifiable consent.** Every read is checked against an Ed25519-signed token for scope, expiry and signature. The agent's vault tools are bound to one token, and the agent never learns the names of fields outside it.
- **Validated output.** The agent's answer must pass the Zod schemas and the business rules (passport validity, minimum age, date ordering) before it is returned.
- **Least data on-chain.** Contracts store hashes, statuses and fees. Roles (`AUTHORITY_ROLE`, `SLASHER_ROLE`, `REWARDER_ROLE`) gate every privileged action.

Values the agent reads are sent to the model provider you configure. Use a provider whose data terms you accept, or a locally hosted model. See [SECURITY.md](SECURITY.md) and the [threat model](docs/architecture.md#threat-model-and-limitations).

## Development

| Command          | What it does                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm build`     | Builds every package (TypeScript, generated schema types, Solidity)   |
| `pnpm test`      | Runs the Vitest suites, the Hardhat contract tests and the quickstart |
| `pnpm typecheck` | Type-checks sources and tests                                         |
| `pnpm lint`      | ESLint                                                                |
| `pnpm format`    | Prettier (including Solidity)                                         |
| `pnpm check`     | Everything CI runs                                                    |

Contracts compile with the `solc` 0.8.28 npm package, so no compiler download is needed. Set `SOLC_PATH` to a native `solc` binary for faster builds.

```
onchain-v1/
├── packages/
│   ├── crypto/          @vault/crypto        primitives
│   ├── vault-client/    @vault/vault-client  DataVault SDK and storage adapters
│   ├── agent/           @vault/agent         LangChain agent, schemas, validation
│   ├── contracts/       @vault/contracts     Solidity, tests, Ignition module
│   └── schemas/         @vault/schemas       JSON Schemas, types, examples
├── examples/            runnable examples
└── docs/                architecture and design notes
```

## Roadmap

- Zero-knowledge claims: prove predicates such as "age ≥ 18" over Poseidon commitments instead of signing them.
- Token-based fee payment in `ApplicationRegistry` using `VisaToken.calculateDiscountedFee`.
- Document upload pipeline for the authority vault (`UploadedDocument`).
- A reference web client.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Hridam Basu
