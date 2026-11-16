/*
Cryptographic Signatures for Consent Tokens

Uses Ed25519 for efficient signing of consent objects.
Consent signatures prove that the user authorized access to specific fields.
*/

// Consent interface (duplicated to avoid circular dependency)
export interface Consent {
  fields: string[];
  purpose: string;
  expiresAt: Date;
  signature: string;
}

const encoder = new TextEncoder();

/**
 * Generates an Ed25519 key pair for signing consent tokens
 * @returns Object with privateKey and publicKey as CryptoKey objects
 */
export async function generateSigningKeyPair(): Promise<{
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'Ed25519'
    },
    true,
    ['sign', 'verify']
  );

  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey
  };
}

/**
 * Serializes a consent object to a canonical string for signing
 * @param consent - The consent object to serialize
 * @returns Canonical string representation
 */
function serializeConsent(consent: Consent): string {
  return JSON.stringify({
    fields: consent.fields.sort(),
    purpose: consent.purpose,
    expiresAt: consent.expiresAt.toISOString()
  });
}

/**
 * Signs a consent token with a private key
 * @param privateKey - Ed25519 private key
 * @param consent - The consent object to sign
 * @returns Base64-encoded signature
 */
export async function signConsent(
  privateKey: CryptoKey,
  consent: Consent
): Promise<string> {
  const message = serializeConsent(consent);
  const messageBytes = encoder.encode(message);

  const signature = await crypto.subtle.sign(
    {
      name: 'Ed25519'
    },
    privateKey,
    messageBytes
  );

  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

/**
 * Verifies a consent token signature
 * @param publicKey - Ed25519 public key
 * @param consent - The consent object to verify
 * @param signature - Base64-encoded signature
 * @returns true if signature is valid
 */
export async function verifyConsent(
  publicKey: CryptoKey,
  consent: Consent,
  signature: string
): Promise<boolean> {
  const message = serializeConsent(consent);
  const messageBytes = encoder.encode(message);
  const signatureBinary = atob(signature);
  const signatureBytes = new Uint8Array(signatureBinary.length);
  for (let i = 0; i < signatureBinary.length; i++) {
    signatureBytes[i] = signatureBinary.charCodeAt(i);
  }

  return crypto.subtle.verify(
    {
      name: 'Ed25519'
    },
    publicKey,
    signatureBytes,
    messageBytes
  );
}

/**
 * Exports a public key to a hex string for storage/transmission
 * @param publicKey - Ed25519 public key
 * @returns Hex-encoded public key
 */
export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const exported = await crypto.subtle.exportKey('raw', publicKey);
  return Array.from(new Uint8Array(exported), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Imports a public key from a hex string
 * @param hexKey - Hex-encoded public key
 * @returns CryptoKey public key object
 */
export async function importPublicKey(hexKey: string): Promise<CryptoKey> {
  const keyBytes = new Uint8Array(hexKey.length / 2);
  for (let i = 0; i < hexKey.length; i += 2) {
    keyBytes[i / 2] = parseInt(hexKey.slice(i, i + 2), 16);
  }
  return crypto.subtle.importKey(
    'raw',
    keyBytes,
    {
      name: 'Ed25519'
    },
    true,
    ['verify']
  );
}

