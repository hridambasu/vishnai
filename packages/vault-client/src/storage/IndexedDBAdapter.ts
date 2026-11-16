/*
IndexedDB Adapter for Persistent Local Storage

Provides persistent browser storage for encrypted fields using IndexedDB.
This is the primary local storage mechanism for the vault.
*/

import { StorageAdapter } from './StorageAdapter';
import { EncryptedField } from '@vault/crypto';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

interface VaultDB extends DBSchema {
  fields: {
    key: string;
    value: EncryptedField;
  };
}

const DB_NAME = 'vault-db';
const DB_VERSION = 1;
const STORE_NAME = 'fields';

export class IndexedDBAdapter implements StorageAdapter {
  private db: IDBPDatabase<VaultDB> | null = null;

  private async getDB(): Promise<IDBPDatabase<VaultDB>> {
    if (this.db) {
      return this.db;
    }

    this.db = await openDB<VaultDB>(DB_NAME, DB_VERSION, {
      upgrade(db: IDBPDatabase<VaultDB>) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      }
    });

    return this.db;
  }

  async put(field: EncryptedField): Promise<void> {
    const db = await this.getDB();
    await db.put(STORE_NAME, field, field.field_id);
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    const db = await this.getDB();
    return (await db.get(STORE_NAME, fieldId)) ?? null;
  }

  async delete(fieldId: string): Promise<void> {
    const db = await this.getDB();
    await db.delete(STORE_NAME, fieldId);
  }

  async list(): Promise<string[]> {
    const db = await this.getDB();
    return await db.getAllKeys(STORE_NAME);
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

