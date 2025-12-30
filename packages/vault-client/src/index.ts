/*
Public SDK Entry Point
*/
export { DataVault } from './DataVault';
export { MemoryAdapter } from './storage/MemoryAdapter';
export { IndexedDBAdapter } from './storage/IndexedDBAdapter';
export { IPFSAdapter } from './storage/IPFSAdapter';
export type { Consent } from './consent/Consent';

// Example Usage
import { DataVault, MemoryAdapter } from '@vault/vault-client';
import { generateRootKey } from '@vault/crypto';

const rootKey = await generateRootKey();
const vault = new DataVault(rootKey, new MemoryAdapter());

await vault.putField('passport_number', 'passport.v1', 'A12345678');

const consent = {
  fields: ['passport_number'],
  purpose: 'visa-application',
  expiresAt: new Date(Date.now() + 3600_000),
  signature: 'user-signed'
};

const passport = await vault.getField('passport_number', consent);

