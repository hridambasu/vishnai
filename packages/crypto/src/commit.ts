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

  // Convert ArrayBuffer to hex string without using Buffer (for browser compatibility)
  const bytes = new Uint8Array(hash);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return hex;
}
