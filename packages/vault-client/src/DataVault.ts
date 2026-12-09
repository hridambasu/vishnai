import {
  createEncryptedField,
  openEncryptedField,
  signClaim,
  verifyConsent,
  type Claim,
  type Consent,
  type EncryptedField,
  type OpenedField
} from '@vault/crypto';

import { ConsentError, FieldNotFoundError } from './errors.js';
import type { StorageAdapter } from './storage/StorageAdapter.js';

export interface DataVaultOptions {
  /** HKDF root key from `generateRootKey` / `importRootKey`. */
  rootKey: CryptoKey;
  /** Where encrypted fields are persisted. */
  storage: StorageAdapter;
  /** Ed25519 public key of the vault owner. Every consent token must be signed by it. */
  consentPublicKey: CryptoKey;
  /** Clock, injectable for tests. */
  now?: () => Date;
}

/** Reads a field inside {@link DataVault.deriveClaim}; restricted to the claim's consent. */
export type FieldReader = (fieldId: string) => Promise<string>;

export interface DeriveClaimOptions {
  claimId: string;
  /** Human-readable statement the claim asserts. */
  statement: string;
  /** Consent covering every field the evaluator reads. */
  consent: Consent;
  /** Ed25519 private key that signs the claim. */
  signingKey: CryptoKey;
  /** Computes the claim's boolean value from vault data. */
  evaluate: (read: FieldReader) => boolean | Promise<boolean>;
  /** Claim lifetime in milliseconds. Defaults to 24 hours. */
  validForMs?: number;
}

const DEFAULT_CLAIM_VALIDITY_MS = 24 * 60 * 60 * 1000;

/**
 * Client-side encrypted data vault.
 *
 * Plaintext enters only through {@link putField} and leaves only through
 * consent-checked reads. Everything handed to storage is an
 * {@link EncryptedField}: ciphertext plus a salted commitment.
 */
export class DataVault {
  readonly #rootKey: CryptoKey;
  readonly #storage: StorageAdapter;
  readonly #consentPublicKey: CryptoKey;
  readonly #now: () => Date;

  constructor(options: DataVaultOptions) {
    this.#rootKey = options.rootKey;
    this.#storage = options.storage;
    this.#consentPublicKey = options.consentPublicKey;
    this.#now = options.now ?? (() => new Date());
  }

  /**
   * Encrypts and stores a value, replacing any previous value for the field.
   * Returns the stored record, whose `commitment` can be published on-chain.
   */
  async putField(fieldId: string, schemaVersion: string, value: string): Promise<EncryptedField> {
    const field = await createEncryptedField(this.#rootKey, fieldId, schemaVersion, value, {
      now: this.#now()
    });
    await this.#storage.put(field);
    return field;
  }

  /** Decrypts a field. Requires a valid consent token covering it. */
  async getField(fieldId: string, consent: Consent): Promise<string> {
    return (await this.revealField(fieldId, consent)).value;
  }

  /**
   * Decrypts a field and returns its commitment opening `(value, salt)`, for
   * verification by `CommitReveal.verify` or a relying party.
   */
  async revealField(fieldId: string, consent: Consent): Promise<OpenedField> {
    await this.#authorize(fieldId, consent);
    return openEncryptedField(this.#rootKey, await this.#load(fieldId));
  }

  /** Returns the encrypted record for a field. Requires consent. */
  async exportField(fieldId: string, consent: Consent): Promise<EncryptedField> {
    await this.#authorize(fieldId, consent);
    return this.#load(fieldId);
  }

  /**
   * Returns a field's commitment. Commitments are salted and therefore reveal
   * nothing about the value, so no consent is required.
   */
  async getCommitment(fieldId: string): Promise<string> {
    return (await this.#load(fieldId)).commitment;
  }

  /**
   * Evaluates a predicate over vault data and returns a signed claim, so the
   * result can be shared without the underlying values.
   */
  async deriveClaim(options: DeriveClaimOptions): Promise<Claim> {
    const read: FieldReader = (fieldId) => this.getField(fieldId, options.consent);
    const value = await options.evaluate(read);
    if (typeof value !== 'boolean') {
      throw new TypeError(`Claim "${options.claimId}" evaluator must return a boolean`);
    }

    const issuedAt = this.#now();
    const validUntil = new Date(
      issuedAt.getTime() + (options.validForMs ?? DEFAULT_CLAIM_VALIDITY_MS)
    );
    return signClaim(options.signingKey, {
      claim_id: options.claimId,
      statement: options.statement,
      value,
      issued_at: issuedAt.toISOString(),
      valid_until: validUntil.toISOString()
    });
  }

  /** Lists the IDs of stored fields. */
  async listFields(): Promise<string[]> {
    return this.#storage.list();
  }

  /** Returns whether a field is stored. */
  async hasField(fieldId: string): Promise<boolean> {
    return (await this.#storage.get(fieldId)) !== null;
  }

  /** Deletes a field. Deleting a missing field is a no-op. */
  async deleteField(fieldId: string): Promise<void> {
    await this.#storage.delete(fieldId);
  }

  async #authorize(fieldId: string, consent: Consent): Promise<void> {
    if (!consent.fields.includes(fieldId)) {
      throw new ConsentError(fieldId, 'not-covered');
    }
    if (consent.expiresAt.getTime() <= this.#now().getTime()) {
      throw new ConsentError(fieldId, 'expired');
    }
    if (!(await verifyConsent(this.#consentPublicKey, consent))) {
      throw new ConsentError(fieldId, 'invalid-signature');
    }
  }

  async #load(fieldId: string): Promise<EncryptedField> {
    const field = await this.#storage.get(fieldId);
    if (field === null) {
      throw new FieldNotFoundError(fieldId);
    }
    return field;
  }
}
