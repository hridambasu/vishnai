/**
 * High-level helpers that turn a plaintext value into an {@link EncryptedField}
 * and back.
 *
 * The value and its commitment salt are sealed together in one AES-GCM
 * ciphertext, so the vault can later reveal `(value, salt)` for on-chain
 * verification without storing the salt anywhere in the clear. The field's
 * schema version is bound to the ciphertext as associated data.
 */
import { computeCommitmentHash, generateSalt } from './commitment.js';
import { decryptField, encryptField } from './encrypt.js';
import { DecryptionError, IntegrityError } from './errors.js';
import type { EncryptedField, OpenedField } from './types.js';

const PAYLOAD_VERSION = 1;

interface SealedPayload {
  v: typeof PAYLOAD_VERSION;
  value: string;
  salt: string;
}

function associatedData(fieldId: string, schemaVersion: string): string {
  return JSON.stringify(['vault-field/v1', fieldId, schemaVersion]);
}

function isSealedPayload(value: unknown): value is SealedPayload {
  if (typeof value !== 'object' || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    payload.v === PAYLOAD_VERSION &&
    typeof payload.value === 'string' &&
    typeof payload.salt === 'string'
  );
}

export interface CreateEncryptedFieldOptions {
  /** Commitment salt. A fresh random salt is used when omitted. */
  salt?: string;
  /** Creation time. Defaults to now. */
  now?: Date;
}

/** Encrypts `value` and commits to it. */
export async function createEncryptedField(
  rootKey: CryptoKey,
  fieldId: string,
  schemaVersion: string,
  value: string,
  options: CreateEncryptedFieldOptions = {}
): Promise<EncryptedField> {
  const salt = options.salt ?? generateSalt();
  const commitment = computeCommitmentHash(value, salt);
  const payload: SealedPayload = { v: PAYLOAD_VERSION, value, salt };

  const { ciphertext, iv } = await encryptField(
    rootKey,
    fieldId,
    JSON.stringify(payload),
    associatedData(fieldId, schemaVersion)
  );

  return {
    field_id: fieldId,
    schema_version: schemaVersion,
    ciphertext,
    iv,
    commitment,
    created_at: (options.now ?? new Date()).toISOString()
  };
}

/**
 * Decrypts a field and checks it against its commitment.
 *
 * @throws {DecryptionError} if the field cannot be decrypted.
 * @throws {IntegrityError} if the decrypted value does not open the stored commitment.
 */
export async function openEncryptedField(
  rootKey: CryptoKey,
  field: EncryptedField
): Promise<OpenedField> {
  const plaintext = await decryptField(
    rootKey,
    field.field_id,
    { ciphertext: field.ciphertext, iv: field.iv },
    associatedData(field.field_id, field.schema_version)
  );

  let payload: unknown;
  try {
    payload = JSON.parse(plaintext);
  } catch (cause) {
    throw new DecryptionError(`Unrecognised payload in field "${field.field_id}"`, { cause });
  }
  if (!isSealedPayload(payload)) {
    throw new DecryptionError(`Unrecognised payload in field "${field.field_id}"`);
  }

  if (computeCommitmentHash(payload.value, payload.salt) !== field.commitment.toLowerCase()) {
    throw new IntegrityError(`Commitment mismatch for field "${field.field_id}"`);
  }

  return { value: payload.value, salt: payload.salt, commitment: field.commitment };
}
