export async function generateRootKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    {
      name: 'HKDF',
      hash: 'SHA-256'
    },
    true,
    ['deriveKey']
  );
}
