/*
Core DataVault Class
*/
import { StorageAdapter } from './storage/StorageAdapter';
import { Consent, isConsentValid } from './consent/Consent';
import {
  createEncryptedField,
  openEncryptedField,
  EncryptedField
} from '@vault/crypto';

export class DataVault {
  private rootKey: CryptoKey;
  private storage: StorageAdapter;

  constructor(rootKey: CryptoKey, storage: StorageAdapter) {
    this.rootKey = rootKey;
    this.storage = storage;
  }

  // 🔐 Write (User Action Only)
  async putField(
    fieldId: string,
    schemaVersion: string,
    value: string
  ): Promise<void> {
    const encrypted = await createEncryptedField(
      this.rootKey,
      fieldId,
      schemaVersion,
      value
    );

    await this.storage.put(encrypted);
  }

  // 🔓 Read (Consent Required)
  async getField(
    fieldId: string,
    consent: Consent
  ): Promise<string> {
    if (!isConsentValid(consent, fieldId)) {
      throw new Error(`Consent does not permit access to ${fieldId}`);
    }

    const field = await this.storage.get(fieldId);
    if (!field) {
      throw new Error(`Field ${fieldId} not found`);
    }

    return openEncryptedField(this.rootKey, field);
  }

  // 🧾 Export Encrypted (Safe for Backend)
  async exportField(
    fieldId: string,
    consent: Consent
  ): Promise<EncryptedField> {
    if (!isConsentValid(consent, fieldId)) {
      throw new Error(`Consent does not permit export of ${fieldId}`);
    }

    const field = await this.storage.get(fieldId);
    if (!field) {
      throw new Error(`Field ${fieldId} not found`);
    }

    return field;
  }

  // 🧮 Derived Claim (Phase 1: Signed Boolean)
  async generateClaim(
    claimId: string,
    evaluator: () => Promise<boolean>
  ): Promise<string> {
    const value = await evaluator();
    const payload = JSON.stringify({
      claimId,
      value,
      issuedAt: new Date().toISOString()
    });

    const signature = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(payload)
    );

    return JSON.stringify({
      ...JSON.parse(payload),
      signature: Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('')
    });
  }

  // 🧹 Housekeeping
  async listFields(): Promise<string[]> {
    return this.storage.list();
  }

  async deleteField(fieldId: string): Promise<void> {
    await this.storage.delete(fieldId);
  }
}

