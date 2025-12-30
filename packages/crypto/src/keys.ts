/*
- One root key per user (never leaves device)
- Per-field keys derived via HKDF
- Field compromise ≠ vault compromise
*/

const encoder = new TextEncoder();

export async function deriveFieldKey(
  rootKey: CryptoKey,
  fieldId: string
): Promise<CryptoKey> {
  const info = encoder.encode(`vault-field:${fieldId}`);

  const hkdfKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('vault-salt-v1'),
      info
    },
    rootKey,
    {
      name: 'AES-GCM',
      length: 256
    },
    false,
    ['encrypt', 'decrypt']
  );

  return hkdfKey;
}

