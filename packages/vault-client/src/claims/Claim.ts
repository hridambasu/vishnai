/*
Claim Interface (No ZK Yet - MVP Safe)
*/
export interface Claim {
  claimId: string;
  value: boolean;
  issuedAt: string;
  expiresAt?: string;
  signature: string;
}

