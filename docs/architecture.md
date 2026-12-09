# Architecture

This document describes how the pieces fit together, the cryptographic design, the on-chain contracts and the limits of the current design.

- [Components](#components)
- [Application flow](#application-flow)
- [Cryptographic design](#cryptographic-design)
- [The agent](#the-agent)
- [Contracts](#contracts)
- [Data model](#data-model)
- [Threat model and limitations](#threat-model-and-limitations)

## Components

```mermaid
flowchart TB
    subgraph Client["Client layer"]
        App["Web app (planned)"] --> SDK["@vault/vault-client"]
    end

    subgraph Vault["Privacy vault"]
        DV["DataVault"]
        Crypto["@vault/crypto<br/>encryption, commitments, signatures"]
        Consent["Consent checks"]
        DV --> Crypto
        DV --> Consent
    end

    subgraph Storage["Storage (untrusted)"]
        Mem["MemoryAdapter"]
        IDB["IndexedDBAdapter"]
        IPFS["IPFSAdapter (Pinata)"]
    end

    subgraph AgentLayer["Agent layer: @vault/agent"]
        Orch["VisaAgentOrchestrator"]
        VT["Vault tools"]
        FT["Form + validation tools"]
        Orch --> VT
        Orch --> FT
    end

    subgraph Chain["On-chain: @vault/contracts"]
        CR["CommitReveal"]
        AR["ApplicationRegistry"]
        TK["VisaToken"]
        ST["AgentStaking"]
        ST --> TK
    end

    SDK --> DV
    SDK --> Orch
    VT --> DV
    DV --> Mem & IDB & IPFS
    DV -. "field commitments" .-> CR
    Orch -. "page commitments" .-> AR
```

| Layer   | Trust assumption                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------- |
| Device  | Holds the root key and the owner's signing key. Trusted.                                                |
| Storage | Sees only ciphertext, IVs and salted commitments. Untrusted: can lose or withhold data, cannot read it. |
| Agent   | Sees the plaintext of consented fields for the lifetime of one token. Its model provider sees the same. |
| Chain   | Public. Sees commitments, statuses, fees and addresses.                                                 |

## Application flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Vault as DataVault
    participant Store as Storage / IPFS
    participant Agent as Agent
    participant Chain as Contracts
    actor Authority

    User->>Vault: putField(id, version, value)
    Vault->>Vault: encrypt field, commit keccak256(value ‖ salt)
    Vault->>Store: EncryptedField (ciphertext + commitment)
    opt Publish a field commitment
        User->>Chain: CommitReveal.commit(fieldId, commitment)
    end

    User->>User: issueConsent(fields, purpose, ttl), signed with owner key
    User->>Agent: processApplication(consent, instructions)
    loop Until the application is complete
        Agent->>Vault: vault_read_field / vault_get_commitment (with consent)
        Vault-->>Agent: value or commitment, if covered and unexpired
        Agent->>Agent: fill_form_page, validate_application
    end
    Agent-->>User: validated application (pages 1-5)

    User->>User: commitApplicationPages: keccak256(pageJson ‖ salt) per page
    User->>Chain: createApplication(id) + fee
    User->>Chain: submitPageCommitments(id, hashes)
    User->>Chain: finalizeApplication(id)

    User-->>Authority: page data + salt (off-chain)
    Authority->>Chain: verifyPageReveal(id, page, data, salt)
    Authority->>Chain: startReview(id), decide(id, approved)
    Chain-->>User: StatusChanged event
```

## Cryptographic design

### Keys

```mermaid
flowchart LR
    RK["Root key material<br/>32 random bytes"] -->|"HKDF-SHA-256<br/>salt: vault-salt-v1<br/>info: vault-field:fieldId"| FK["Per-field AES-256-GCM key"]
    OK["Owner Ed25519 key pair"] --> C["Consent tokens"]
    OK --> CL["Derived claims"]
```

- The **root key** is 32 random bytes, imported as a non-extractable HKDF key. Applications persist the raw material in a platform keystore (WebAuthn PRF output, Secure Enclave or Keychain, a hardware wallet).
- Each field has its **own AES-256-GCM key**, derived with HKDF-SHA-256 using the field ID as context. Compromising one field key reveals nothing about other fields.
- The **owner key** is an Ed25519 key pair used to sign consent tokens and claims.

### Encrypted fields

`createEncryptedField` produces:

```
salt        = 32 random bytes
commitment  = keccak256(utf8(value) ‖ salt)
plaintext   = JSON {"v": 1, "value": value, "salt": salt}
aad         = JSON ["vault-field/v1", field_id, schema_version]
ciphertext  = AES-256-GCM(fieldKey, iv = 12 random bytes, plaintext, aad)
```

- The salt is sealed inside the ciphertext, so the vault can later reveal `(value, salt)` without storing the salt in the clear.
- Binding `schema_version` as associated data stops a record being relabelled with another schema. Binding `field_id` comes from the per-field key.
- `openEncryptedField` re-computes the commitment after decryption and raises `IntegrityError` if it does not match, so a replaced commitment is detected.

### Commitments

`keccak256(value ‖ salt)` is exactly `keccak256(abi.encodePacked(bytes value, bytes32 salt))` in Solidity, so the same opening verifies off-chain (`verifyCommitment`), in `CommitReveal.verify` and in `ApplicationRegistry.verifyPageReveal`. The tests check this equivalence against the deployed contracts.

The salt makes commitments **hiding**: without it, a commitment to a date of birth could be reversed by hashing the few tens of thousands of plausible dates.

For commitments that will be opened inside a zk-SNARK circuit, `poseidonHash` and `poseidonHashString` provide Poseidon over the BN254 scalar field, compatible with circomlib.

### Consent tokens

```ts
interface Consent {
  fields: string[]; // which fields
  purpose: string; // why
  expiresAt: Date; // until when
  signature: string; // Ed25519 over ["vault-consent/v1", sorted fields, purpose, expiry]
}
```

`DataVault` checks every read: the field must be listed, the token unexpired and the signature valid for the owner's key. The canonical encoding sorts and de-duplicates fields, so widening the scope after signing invalidates the token.

### Derived claims

`DataVault.deriveClaim` evaluates a predicate over consented fields and returns a claim signed by the owner, for example `passport_valid_6_months: true`, so a relying party can learn the result without the underlying dates. Claims carry a validity window and a `proof_type` (`ed25519-signature` today, with `zk-snark` reserved).

## The agent

`VisaAgentOrchestrator` builds a LangChain agent per run with:

| Tool                   | Purpose                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `vault_list_fields`    | Lists fields covered by the consent token that exist in the vault.               |
| `vault_read_field`     | Reads one consented field. Out-of-scope reads return an error to the model.      |
| `vault_get_commitment` | Returns a commitment without the value, for `dob_commitment`/`email_commitment`. |
| `fill_form_page`       | Checks one page against its Zod schema.                                          |
| `validate_application` | Checks the whole application against schemas and business rules.                 |

The final answer is produced through LangChain's tool strategy for structured output (`submit_application`), so any tool-calling model works. The orchestrator then:

1. re-validates the answer against `ApplicationOutputSchema`;
2. applies the business rules: arrival in the future, applicant at least 18 on arrival, passport issued in the past, expiring after issue and valid for six months after arrival;
3. checks the application ID matches the one requested;
4. caps model calls per run (default 30).

A failing answer raises `ApplicationValidationError` with the list of problems.

## Contracts

| Contract              | Role                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `CommitReveal`        | Per-user, per-field commitments. `verify` checks an opening without publishing it; `reveal` publishes.  |
| `ApplicationRegistry` | Application lifecycle, fees and the five page commitments. Authorities review through `AUTHORITY_ROLE`. |
| `VisaToken`           | ERC-20 with EIP-2612 permits. Used for staking, rewards and fee discounts.                              |
| `AgentStaking`        | Agents stake tokens; `SLASHER_ROLE` slashes to the treasury; `REWARDER_ROLE` pays from a funded pool.   |

### Application lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending: createApplication (fee)
    Pending --> Pending: submitPageCommitment(s)
    Pending --> Submitted: finalizeApplication (all 5 pages)
    Pending --> Cancelled: cancelApplication
    Submitted --> Cancelled: cancelApplication
    Submitted --> UnderReview: startReview (authority)
    UnderReview --> Approved: decide(true)
    UnderReview --> Rejected: decide(false)
    Approved --> [*]
    Rejected --> [*]
    Cancelled --> [*]
```

### Agent staking

- `stake` registers an agent; the active stake must meet `minimumStake`.
- `requestUnstake` moves stake to a pending withdrawal and starts the cooldown. Pending stake can still be slashed, so an agent cannot escape a penalty by unstaking.
- `slash` takes `slashBps` of active plus pending stake, active first, and sends it to the treasury.
- `reward` pays only from `rewardPool`, which is funded explicitly, so rewards can never consume other agents' stakes.

## Data model

`@vault/schemas` defines the stored representation as JSON Schema (draft 2020-12). Each schema has a validated example in `packages/schemas/examples`.

| Schema                    | Description                                                   |
| ------------------------- | ------------------------------------------------------------- |
| `EncryptedField`          | One encrypted vault field.                                    |
| `ApplicationRegistration` | Page 1. DOB and email appear only as commitments.             |
| `ApplicantDetails`        | Page 2, as encrypted fields.                                  |
| `PassportDetails`         | Page 3, as encrypted fields.                                  |
| `ContactDetails`          | Page 4, as encrypted fields.                                  |
| `SecurityQuestions`       | Page 5. A "yes" answer requires encrypted details.            |
| `DerivedClaim`            | A signed boolean statement about vault data.                  |
| `UploadedDocument`        | Reference and checksum for a document in the authority vault. |
| `ApplicationConfirmation` | The applicant's final confirmation.                           |
| `AgentReview`             | Claims verified and document checks, without personal data.   |

The agent's Zod schemas (`@vault/agent`) describe the other side of the boundary: the plaintext values submitted to the form.

## Threat model and limitations

What the design protects against:

- A storage provider or IPFS gateway reading user data.
- Recovering low-entropy values from published commitments.
- An agent reading fields the applicant did not approve, or using a token after it expires.
- Tampering with ciphertexts, schema labels or commitments in storage.
- Unauthorised status changes, slashing, rewards or fee withdrawals on-chain.

Known limitations:

- **The model provider sees consented values.** The agent sends field values to the configured model. Use a provider whose data terms you accept, or a self-hosted model.
- **Consent tokens are bearer tokens.** They are scoped and short-lived but not bound to a recipient, and there is no revocation list. Keep lifetimes short.
- **Claims are attestations, not proofs.** A derived claim is signed by the vault owner, so a relying party trusts the owner's evaluation. Zero-knowledge claims are on the roadmap.
- **The IPFS index lives in memory.** Persist it with `exportIndex()` or anchor CIDs on-chain.
- **Root key custody is up to the integrating application.** This repository does not ship a keystore.
- **Fees are not refunded on cancellation**, and fee discounts with `VisaToken` are not yet wired into the registry.
- **No audit.** The contracts and cryptography have not been reviewed by a third party.
