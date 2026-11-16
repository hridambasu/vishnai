/*
Vault Access Tool for AI Agent

Allows the agent to access encrypted fields from the user's vault
with proper consent management.
*/

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { DataVault, type Consent } from '@vault/vault-client';
import { generateSigningKeyPair, signConsent } from '@vault/crypto';

export interface VaultToolConfig {
  vault: DataVault;
  signingKey: CryptoKey; // Private key for signing consent
}

/**
 * Creates a tool for accessing the vault
 */
export function createVaultAccessTool(config: VaultToolConfig) {
  return tool(
    async ({ fieldId, purpose }: { fieldId: string; purpose: string }) => {
      // Create consent token
      const expiresAt = new Date(Date.now() + 3600_000); // 1 hour
      const consent: Consent = {
        fields: [fieldId],
        purpose,
        expiresAt,
        signature: '' // Will be signed below
      };

      // Sign consent
      const signature = await signConsent(config.signingKey, consent);
      consent.signature = signature;

      // Access field
      try {
        const value = await config.vault.getField(fieldId, consent);
        return {
          success: true,
          fieldId,
          value
        };
      } catch (error) {
        return {
          success: false,
          fieldId,
          error: error instanceof Error ? error.message : 'Unknown error'
        };
      }
    },
    {
      name: 'vault_access',
      description:
        'Access an encrypted field from the user vault. Requires fieldId and purpose for consent.',
      schema: z.object({
        fieldId: z.string().describe('The field ID to access (e.g., passport_number, dob)'),
        purpose: z.string().describe('Purpose for accessing this field (e.g., visa-application)')
      })
    }
  );
}

/**
 * Creates a tool for listing available fields
 */
export function createVaultListTool(config: { vault: DataVault }) {
  return tool(
    async () => {
      const fields = await config.vault.listFields();
      return {
        fields,
        count: fields.length
      };
    },
    {
      name: 'vault_list_fields',
      description: 'List all available field IDs in the vault',
      schema: z.object({})
    }
  );
}

