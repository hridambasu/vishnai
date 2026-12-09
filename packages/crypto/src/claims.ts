/**
 * Derived claims: signed boolean statements about vault data (for example
 * "passport valid for 6 months after arrival") that can be shared instead of
 * the underlying values. Matches `derived-claim.schema.json`.
 *
 * Claims are currently attested with an Ed25519 signature from the vault
 * owner. The `proof_type` field leaves room for zero-knowledge proofs.
 */
import { signMessage, verifyMessage } from './signatures.js';

export const CLAIM_PROOF_TYPE = 'ed25519-signature';

export interface Claim {
  claim_id: string;
  /** Human-readable statement, e.g. `expiry_date >= arrival + 6 months`. */
  statement: string;
  value: boolean;
  proof_type: typeof CLAIM_PROOF_TYPE;
  /** Base64 signature over {@link serializeClaim}. */
  proof: string;
  issued_at: string;
  valid_until: string;
}

export type UnsignedClaim = Omit<Claim, 'proof' | 'proof_type'>;

/** Canonical encoding of the signed portion of a claim. */
export function serializeClaim(claim: UnsignedClaim): string {
  return JSON.stringify([
    'vault-claim/v1',
    claim.claim_id,
    claim.statement,
    claim.value,
    claim.issued_at,
    claim.valid_until
  ]);
}

/** Signs a claim. */
export async function signClaim(privateKey: CryptoKey, claim: UnsignedClaim): Promise<Claim> {
  return {
    ...claim,
    proof_type: CLAIM_PROOF_TYPE,
    proof: await signMessage(privateKey, serializeClaim(claim))
  };
}

/**
 * Verifies a claim's signature and that `now` falls inside its validity window.
 */
export async function verifyClaim(
  publicKey: CryptoKey,
  claim: Claim,
  now: Date = new Date()
): Promise<boolean> {
  if (claim.proof_type !== CLAIM_PROOF_TYPE) return false;
  const issuedAt = Date.parse(claim.issued_at);
  const validUntil = Date.parse(claim.valid_until);
  if (Number.isNaN(issuedAt) || Number.isNaN(validUntil)) return false;
  if (now.getTime() < issuedAt || now.getTime() >= validUntil) return false;
  return verifyMessage(publicKey, serializeClaim(claim), claim.proof);
}
