export {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  hexToBytes,
  utf8Decode,
  utf8Encode
} from './encoding.js';
export { DecryptionError, IntegrityError } from './errors.js';
export {
  ROOT_KEY_LENGTH,
  deriveFieldKey,
  generateRootKey,
  generateRootKeyMaterial,
  importRootKey
} from './keys.js';
export { IV_LENGTH, decryptField, encryptField, type EncryptedPayload } from './encrypt.js';
export {
  SALT_LENGTH,
  computeCommitmentHash,
  createCommitment,
  generateSalt,
  verifyCommitment,
  type Commitment
} from './commitment.js';
export {
  createEncryptedField,
  openEncryptedField,
  type CreateEncryptedFieldOptions
} from './fields.js';
export {
  exportPublicKey,
  generateSigningKeyPair,
  importPublicKey,
  signMessage,
  verifyMessage
} from './signatures.js';
export {
  consentCovers,
  issueConsent,
  serializeConsent,
  signConsent,
  verifyConsent,
  type Consent,
  type IssueConsentOptions,
  type UnsignedConsent
} from './consent.js';
export {
  CLAIM_PROOF_TYPE,
  serializeClaim,
  signClaim,
  verifyClaim,
  type Claim,
  type UnsignedClaim
} from './claims.js';
export {
  BN254_SCALAR_FIELD,
  POSEIDON_MAX_INPUTS,
  poseidonHash,
  poseidonHashBytes,
  poseidonHashString
} from './zk/poseidon.js';
export type { EncryptedField, OpenedField } from './types.js';
