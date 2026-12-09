import type { EncryptedField } from '@vault/crypto';

import type { StorageAdapter } from './StorageAdapter.js';

/** Volatile in-memory storage, for tests and short-lived sessions. */
export class MemoryAdapter implements StorageAdapter {
  readonly #store = new Map<string, EncryptedField>();

  async put(field: EncryptedField): Promise<void> {
    this.#store.set(field.field_id, structuredClone(field));
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    const field = this.#store.get(fieldId);
    return field === undefined ? null : structuredClone(field);
  }

  async delete(fieldId: string): Promise<void> {
    this.#store.delete(fieldId);
  }

  async list(): Promise<string[]> {
    return [...this.#store.keys()];
  }
}
