import { describe, expect, it } from 'vitest';

import { createFormFillerTool, createValidatorTool, createVaultTools } from '../src/index.js';
import { APPLICANT, NOW, makeVault, validApplication } from './fixtures.js';

async function vaultTools() {
  const { vault, consent } = await makeVault();
  const [list, read, commitment] = createVaultTools({ vault, consent });
  return { vault, list, read, commitment };
}

const parse = (output: unknown) => JSON.parse(output as string) as Record<string, unknown>;

describe('vault tools', () => {
  it('lists only fields covered by the consent', async () => {
    const { list } = await vaultTools();
    const { fields } = parse(await list.invoke({}));
    expect(fields).toContain('passport_number');
    expect(fields).not.toContain('religion');
  });

  it('reads consented fields', async () => {
    const { read } = await vaultTools();
    expect(parse(await read.invoke({ fieldId: 'passport_number' }))).toEqual({
      fieldId: 'passport_number',
      value: APPLICANT.passport_number
    });
  });

  it('refuses fields outside the consent without throwing', async () => {
    const { read, commitment } = await vaultTools();
    expect(parse(await read.invoke({ fieldId: 'religion' })).error).toMatch(/denied/);
    expect(parse(await commitment.invoke({ fieldId: 'religion' })).error).toMatch(/not covered/);
  });

  it('returns commitments without values', async () => {
    const { vault, commitment } = await vaultTools();
    const output = parse(await commitment.invoke({ fieldId: 'dob' }));
    expect(output).toEqual({ fieldId: 'dob', commitment: await vault.getCommitment('dob') });
    expect(JSON.stringify(output)).not.toContain(APPLICANT.dob);
  });
});

describe('form tools', () => {
  it('checks a page against its schema', async () => {
    const { vault } = await makeVault();
    const application = await validApplication(vault);
    const tool = createFormFillerTool();

    expect(parse(await tool.invoke({ page: 3, data: application.page_3 }))).toMatchObject({
      page: 3,
      valid: true
    });

    const invalid = parse(await tool.invoke({ page: 3, data: { passport_number: 'x' } }));
    expect(invalid.valid).toBe(false);
    expect(invalid.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/^passport_number:/)])
    );
  });

  it('validates the whole application', async () => {
    const { vault } = await makeVault();
    const application = await validApplication(vault);
    const tool = createValidatorTool({ now: NOW });

    expect(parse(await tool.invoke({ application }))).toEqual({ valid: true, errors: [] });
    const expired = {
      ...application,
      page_3: { ...application.page_3, expiry_date: '2026-10-01' }
    };
    expect(parse(await tool.invoke({ application: expired })).valid).toBe(false);
  });
});
