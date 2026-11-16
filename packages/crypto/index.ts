/*
High-Level Vault Helper (Field → EncryptedField)
*/
import { encryptField, decryptField } from './encrypt';
import { commit } from './commit';
import { EncryptedField } from './types';
import { generateRootKey } from './vault_client';

export async function createEncryptedField(
  rootKey: CryptoKey,
  fieldId: string,
  schemaVersion: string,
  value: string
): Promise<EncryptedField> {
  const { ciphertext, iv } = await encryptField(rootKey, fieldId, value);
  const commitment = await commit(value);

  return {
    field_id: fieldId,
    schema_version: schemaVersion,
    ciphertext: JSON.stringify({ ciphertext, iv }),
    commitment,
    created_at: new Date().toISOString()
  };
}

export async function openEncryptedField(
  rootKey: CryptoKey,
  field: EncryptedField
): Promise<string> {
  const parsed = JSON.parse(field.ciphertext);
  return decryptField(
    rootKey,
    field.field_id,
    parsed.ciphertext,
    parsed.iv
  );
}

export { generateRootKey };
export type { EncryptedField };
