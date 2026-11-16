/*
In-Memory Adapter (For Tests & MVP)
*/
import { StorageAdapter } from './StorageAdapter';
import { EncryptedField } from '@vault/crypto';

export class MemoryAdapter implements StorageAdapter {
  private store = new Map<string, EncryptedField>();

  async put(field: EncryptedField): Promise<void> {
    this.store.set(field.field_id, field);
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    return this.store.get(fieldId) ?? null;
  }

  async delete(fieldId: string): Promise<void> {
    this.store.delete(fieldId);
  }

  async list(): Promise<string[]> {
    return Array.from(this.store.keys());
  }
}

