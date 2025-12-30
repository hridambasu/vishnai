// Capability Token
export interface Consent {
  fields: string[];
  purpose: string;
  expiresAt: Date;
  signature: string; // signed by user root key
}

export function isConsentValid(consent: Consent, fieldId: string): boolean {
  return (
    consent.fields.includes(fieldId) &&
    consent.expiresAt.getTime() > Date.now()
  );
}

