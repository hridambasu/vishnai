/** Thrown when a ciphertext cannot be decrypted (wrong key, wrong field, or tampering). */
export class DecryptionError extends Error {
  override readonly name = 'DecryptionError';
}

/** Thrown when decrypted data does not match the commitment stored alongside it. */
export class IntegrityError extends Error {
  override readonly name = 'IntegrityError';
}
