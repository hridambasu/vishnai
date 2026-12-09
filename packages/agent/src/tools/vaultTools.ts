/**
 * Vault tools. They are bound to one consent token, so the agent can read
 * exactly the fields the applicant approved and nothing else. The agent never
 * sees field names outside the consent.
 */
import type { Consent } from '@vault/crypto';
import type { DataVault } from '@vault/vault-client';
import { tool } from 'langchain';
import { z } from 'zod';

export interface VaultToolsConfig {
  vault: DataVault;
  consent: Consent;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const fieldIdSchema = z.object({
  fieldId: z.string().describe('Vault field ID, e.g. passport_number or dob')
});

/** Creates `vault_list_fields`, `vault_read_field` and `vault_get_commitment`. */
export function createVaultTools({ vault, consent }: VaultToolsConfig) {
  const listFields = tool(
    async () => {
      const present = await Promise.all(consent.fields.map((id) => vault.hasField(id)));
      const fields = consent.fields.filter((_, i) => present[i]);
      return JSON.stringify({ fields });
    },
    {
      name: 'vault_list_fields',
      description: 'List the vault fields you are allowed to read.',
      schema: z.object({})
    }
  );

  const readField = tool(
    async ({ fieldId }) => {
      try {
        const value = await vault.getField(fieldId, consent);
        return JSON.stringify({ fieldId, value });
      } catch (error) {
        return JSON.stringify({ fieldId, error: errorMessage(error) });
      }
    },
    {
      name: 'vault_read_field',
      description: 'Read the decrypted value of one vault field you are allowed to read.',
      schema: fieldIdSchema
    }
  );

  const getCommitment = tool(
    async ({ fieldId }) => {
      if (!consent.fields.includes(fieldId)) {
        return JSON.stringify({ fieldId, error: 'Field is not covered by the consent token' });
      }
      try {
        return JSON.stringify({ fieldId, commitment: await vault.getCommitment(fieldId) });
      } catch (error) {
        return JSON.stringify({ fieldId, error: errorMessage(error) });
      }
    },
    {
      name: 'vault_get_commitment',
      description:
        'Get the commitment hash of a vault field without revealing its value. Use it for commitment fields such as dob_commitment.',
      schema: fieldIdSchema
    }
  );

  return [listFields, readField, getCommitment] as const;
}
