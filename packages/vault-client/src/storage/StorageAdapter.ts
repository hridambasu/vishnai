import type { EncryptedField } from '@vault/crypto';

/**
 * Persistence for encrypted fields. Implementations only ever see ciphertext
 * and commitments, so they can be untrusted (a server, IPFS, a browser store).
 */
export interface StorageAdapter {
  /** Stores a field, replacing any existing record with the same `field_id`. */
  put(field: EncryptedField): Promise<void>;
  /** Returns the field, or `null` if it does not exist. */
  get(fieldId: string): Promise<EncryptedField | null>;
  /** Removes a field. Removing a missing field is a no-op. */
  delete(fieldId: string): Promise<void>;
  /** Lists stored field IDs. */
  list(): Promise<string[]>;
}
