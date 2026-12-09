# @vault/crypto

Cryptographic primitives for the data vault. Built on WebCrypto, so it runs unchanged in browsers and Node.js 22+.

| Area        | API                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| Keys        | `generateRootKey`, `generateRootKeyMaterial`, `importRootKey`, `deriveFieldKey`                          |
| Encryption  | `encryptField`, `decryptField` (AES-256-GCM, optional associated data)                                   |
| Fields      | `createEncryptedField`, `openEncryptedField`                                                             |
| Commitments | `createCommitment`, `computeCommitmentHash`, `verifyCommitment`, `generateSalt`                          |
| Signatures  | `generateSigningKeyPair`, `signMessage`, `verifyMessage`, `exportPublicKey`, `importPublicKey` (Ed25519) |
| Consent     | `issueConsent`, `signConsent`, `verifyConsent`, `consentCovers`                                          |
| Claims      | `signClaim`, `verifyClaim`                                                                               |
| ZK hashing  | `poseidonHash`, `poseidonHashBytes`, `poseidonHashString` (BN254, circomlib-compatible)                  |

## Example

```ts
import {
  createEncryptedField,
  generateRootKey,
  openEncryptedField,
  verifyCommitment
} from '@vault/crypto';

const rootKey = await generateRootKey();
const field = await createEncryptedField(rootKey, 'dob', 'identity.dob.v1', '1990-01-01');
// { field_id, schema_version, ciphertext, iv, commitment, created_at }

const { value, salt } = await openEncryptedField(rootKey, field);
verifyCommitment(field.commitment, value, salt); // true
```

## Guarantees

- Per-field keys: HKDF-SHA-256 from the root key with the field ID as context.
- Fresh 96-bit IV per encryption; schema version bound as associated data.
- Commitments are `keccak256(utf8(value) ‖ salt)` with a 32-byte random salt, identical to `keccak256(abi.encodePacked(value, salt))` in Solidity.
- Decryption failures raise `DecryptionError`; a commitment that does not match the decrypted value raises `IntegrityError`.
- Consent and claim signatures use domain-separated canonical encodings.

See [docs/architecture.md](../../docs/architecture.md#cryptographic-design) for the full design.
