/*
Storage Adapter Interface (Critical Abstraction)
*/
import { EncryptedField } from '@vault/crypto';

export interface StorageAdapter {
  put(field: EncryptedField): Promise<void>;
  get(fieldId: string): Promise<EncryptedField | null>;
  delete(fieldId: string): Promise<void>;
  list(): Promise<string[]>;
}

