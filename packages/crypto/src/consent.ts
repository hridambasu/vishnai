/**
 * Consent tokens: short-lived, purpose-bound capabilities that let a caller
 * (for example the form-filling agent) read specific vault fields.
 *
 * A token is signed by the vault owner's Ed25519 key and checked by the vault
 * on every access.
 */
import { signMessage, verifyMessage } from './signatures.js';

export interface Consent {
  /** Field IDs the bearer may read. */
  fields: string[];
  /** Why access is granted, e.g. `visa-application`. */
  purpose: string;
  /** Expiry time; access is refused at or after this instant. */
  expiresAt: Date;
  /** Base64 Ed25519 signature over {@link serializeConsent}. */
  signature: string;
}

export type UnsignedConsent = Omit<Consent, 'signature'>;

export interface IssueConsentOptions {
  fields: string[];
  purpose: string;
  /** Lifetime in milliseconds. Defaults to 15 minutes. */
  ttlMs?: number;
  /** Issue time. Defaults to now. */
  now?: Date;
}

const DEFAULT_TTL_MS = 15 * 60 * 1000;

/**
 * Canonical byte-stable encoding of a consent token. Field order and
 * duplicates do not affect the result.
 */
export function serializeConsent(consent: UnsignedConsent): string {
  if (Number.isNaN(consent.expiresAt.getTime())) {
    throw new RangeError('Consent expiresAt is not a valid date');
  }
  return JSON.stringify([
    'vault-consent/v1',
    [...new Set(consent.fields)].sort(),
    consent.purpose,
    consent.expiresAt.toISOString()
  ]);
}

/** Signs a consent token and returns the base64 signature. */
export async function signConsent(
  privateKey: CryptoKey,
  consent: UnsignedConsent
): Promise<string> {
  return signMessage(privateKey, serializeConsent(consent));
}

/** Creates and signs a consent token. */
export async function issueConsent(
  privateKey: CryptoKey,
  options: IssueConsentOptions
): Promise<Consent> {
  if (options.fields.length === 0) {
    throw new TypeError('Consent must cover at least one field');
  }
  const now = options.now ?? new Date();
  const unsigned: UnsignedConsent = {
    fields: [...new Set(options.fields)].sort(),
    purpose: options.purpose,
    expiresAt: new Date(now.getTime() + (options.ttlMs ?? DEFAULT_TTL_MS))
  };
  return { ...unsigned, signature: await signConsent(privateKey, unsigned) };
}

/** Verifies the signature on a consent token. Does not check expiry or scope. */
export async function verifyConsent(publicKey: CryptoKey, consent: Consent): Promise<boolean> {
  let message: string;
  try {
    message = serializeConsent(consent);
  } catch {
    return false;
  }
  return verifyMessage(publicKey, message, consent.signature);
}

/** Returns true when the token covers `fieldId` and has not expired. Does not check the signature. */
export function consentCovers(consent: Consent, fieldId: string, now: Date = new Date()): boolean {
  return consent.fields.includes(fieldId) && consent.expiresAt.getTime() > now.getTime();
}
