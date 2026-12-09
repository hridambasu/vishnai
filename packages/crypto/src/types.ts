/**
 * A single encrypted vault field. This is the only representation of user
 * data that leaves the vault; it matches `encrypted-field.schema.json`.
 */
export interface EncryptedField {
  /** Field identifier, e.g. `passport_number`. */
  field_id: string;
  /** Versioned schema identifier, e.g. `identity.dob.v1`. */
  schema_version: string;
  /** Base64 AES-256-GCM ciphertext (including the authentication tag). */
  ciphertext: string;
  /** Base64 96-bit AES-GCM nonce. */
  iv: string;
  /** `keccak256(utf8(value) || salt)`; the salt is sealed inside the ciphertext. */
  commitment: string;
  /** ISO-8601 creation timestamp. */
  created_at: string;
}

/** The decrypted contents of an {@link EncryptedField}. */
export interface OpenedField {
  value: string;
  /** Salt that opens the field's commitment. */
  salt: string;
  commitment: string;
}
