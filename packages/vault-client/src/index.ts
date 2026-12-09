export {
  DataVault,
  type DataVaultOptions,
  type DeriveClaimOptions,
  type FieldReader
} from './DataVault.js';
export { ConsentError, FieldNotFoundError, type ConsentFailure } from './errors.js';
export type { StorageAdapter } from './storage/StorageAdapter.js';
export { MemoryAdapter } from './storage/MemoryAdapter.js';
export { IndexedDBAdapter, type IndexedDBAdapterOptions } from './storage/IndexedDBAdapter.js';
export { IPFSAdapter, type IPFSAdapterOptions } from './storage/IPFSAdapter.js';

export type { Claim, Consent, EncryptedField, OpenedField } from '@vault/crypto';
