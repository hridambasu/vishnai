# @vault/vault-client

Client-side encrypted data vault. Plaintext enters only through `putField` and leaves only through consent-checked reads; storage sees ciphertext and salted commitments.

## Design principles

- No plaintext persistence.
- No server dependency: encryption happens on the device.
- No implicit access: every read needs a consent token signed by the vault owner.
- Field-level encryption and storage-agnostic persistence.

## Example

```ts
import { generateRootKey, generateSigningKeyPair, issueConsent } from '@vault/crypto';
import { DataVault, MemoryAdapter } from '@vault/vault-client';

const owner = await generateSigningKeyPair();
const vault = new DataVault({
  rootKey: await generateRootKey(),
  storage: new MemoryAdapter(),
  consentPublicKey: owner.publicKey
});

await vault.putField('passport_number', 'passport.number.v1', 'A12345678');

const consent = await issueConsent(owner.privateKey, {
  fields: ['passport_number'],
  purpose: 'visa-application'
});
await vault.getField('passport_number', consent); // 'A12345678'
```

## API

| Method                                            | Consent | Returns                                              |
| ------------------------------------------------- | ------- | ---------------------------------------------------- |
| `putField(id, version, value)`                    | —       | The stored `EncryptedField` (publish its commitment) |
| `getField(id, consent)`                           | yes     | Plaintext value                                      |
| `revealField(id, consent)`                        | yes     | `{ value, salt, commitment }` for on-chain checks    |
| `exportField(id, consent)`                        | yes     | The encrypted record                                 |
| `getCommitment(id)`                               | no      | The salted commitment (reveals nothing)              |
| `deriveClaim(options)`                            | yes     | A signed boolean `Claim`                             |
| `listFields()`, `hasField(id)`, `deleteField(id)` | —       | Housekeeping                                         |

Access failures throw `ConsentError` with `reason` set to `not-covered`, `expired` or `invalid-signature`; missing fields throw `FieldNotFoundError`.

## Storage adapters

| Adapter            | Use                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `MemoryAdapter`    | Tests and short-lived sessions.                                                                 |
| `IndexedDBAdapter` | Persistent browser storage. One database per profile via `dbName`.                              |
| `IPFSAdapter`      | Pins records through Pinata (JWT auth). Persist the `fieldId → CID` index with `exportIndex()`. |

Implement `StorageAdapter` (`put`, `get`, `delete`, `list`) to add another backend.
