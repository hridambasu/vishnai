import type { EncryptedField } from '@vault/crypto';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import type { StorageAdapter } from './StorageAdapter.js';

const STORE_NAME = 'fields';
const DB_VERSION = 1;

interface VaultDB extends DBSchema {
  [STORE_NAME]: {
    key: string;
    value: EncryptedField;
  };
}

export interface IndexedDBAdapterOptions {
  /** Database name. Defaults to `vault-db`; use one per user profile. */
  dbName?: string;
}

/** Persistent browser storage backed by IndexedDB. */
export class IndexedDBAdapter implements StorageAdapter {
  readonly #dbName: string;
  #db: Promise<IDBPDatabase<VaultDB>> | null = null;

  constructor(options: IndexedDBAdapterOptions = {}) {
    this.#dbName = options.dbName ?? 'vault-db';
  }

  #open(): Promise<IDBPDatabase<VaultDB>> {
    this.#db ??= openDB<VaultDB>(this.#dbName, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      }
    });
    return this.#db;
  }

  async put(field: EncryptedField): Promise<void> {
    const db = await this.#open();
    await db.put(STORE_NAME, field, field.field_id);
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    const db = await this.#open();
    return (await db.get(STORE_NAME, fieldId)) ?? null;
  }

  async delete(fieldId: string): Promise<void> {
    const db = await this.#open();
    await db.delete(STORE_NAME, fieldId);
  }

  async list(): Promise<string[]> {
    const db = await this.#open();
    return db.getAllKeys(STORE_NAME);
  }

  /** Closes the database connection. The adapter reopens it on next use. */
  async close(): Promise<void> {
    if (this.#db !== null) {
      (await this.#db).close();
      this.#db = null;
    }
  }
}
