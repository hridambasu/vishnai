/*
Root Key Generation (Once per User)
This lives in the vault client.
Persist securely using:
- WebAuthn
- Secure Enclave / Keychain
- Passkey-derived key
- Hardware wallet (advanced)
*/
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

