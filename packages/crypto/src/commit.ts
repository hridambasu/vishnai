/*
Commitments (Integrity + ZK-Ready)
Purpose:
- Deterministic
- One-way
- Safe to share with backend
- Compatible with future ZK circuits

Note: Poseidon can replace this later without API changes
*/
const encoder = new TextEncoder();

export async function commit(value: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(value)
  );

  return Buffer.from(hash).toString('hex');
}

