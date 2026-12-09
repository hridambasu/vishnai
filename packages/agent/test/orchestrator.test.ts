import { ToolMessage } from '@langchain/core/messages';
import { fakeModel } from '@langchain/core/testing';
import { describe, expect, it } from 'vitest';

import { ApplicationValidationError, VisaAgentOrchestrator } from '../src/index.js';
import { APPLICANT, APPLICATION_ID, NOW, makeVault, validApplication } from './fixtures.js';

function toolMessages(model: ReturnType<typeof fakeModel>): ToolMessage[] {
  const last = model.calls.at(-1)?.messages ?? [];
  return last.filter((m): m is ToolMessage => ToolMessage.isInstance(m));
}

describe('VisaAgentOrchestrator', () => {
  it('runs the agent loop and returns the validated application', async () => {
    const { vault, consent } = await makeVault();
    const application = await validApplication(vault);

    const model = fakeModel()
      .respondWithTools([{ name: 'vault_list_fields', args: {} }])
      .respondWithTools([
        { name: 'vault_read_field', args: { fieldId: 'passport_number' } },
        { name: 'vault_read_field', args: { fieldId: 'religion' } },
        { name: 'vault_get_commitment', args: { fieldId: 'dob' } }
      ])
      .respondWithTools([{ name: 'validate_application', args: { application } }])
      .respondWithTools([{ name: 'submit_application', args: application }]);

    const agent = new VisaAgentOrchestrator({ vault, model, now: () => NOW });
    const result = await agent.processApplication(consent, { applicationId: APPLICATION_ID });

    expect(result).toEqual(application);
    expect(model.callCount).toBe(4);

    const seen = toolMessages(model).map((m) => JSON.parse(m.content as string));
    expect(seen).toEqual(
      expect.arrayContaining([
        { fieldId: 'passport_number', value: APPLICANT.passport_number },
        expect.objectContaining({ fieldId: 'religion', error: expect.stringMatching(/denied/) }),
        { fieldId: 'dob', commitment: application.page_1.dob_commitment },
        { valid: true, errors: [] }
      ])
    );
  });

  it('includes the system prompt and the application ID in the request', async () => {
    const { vault, consent } = await makeVault();
    const application = await validApplication(vault);
    const model = fakeModel().respondWithTools([{ name: 'submit_application', args: application }]);

    await new VisaAgentOrchestrator({ vault, model, now: () => NOW }).processApplication(consent, {
      applicationId: APPLICATION_ID,
      instructions: 'Arriving in Delhi on 2026-09-15.'
    });

    const [system, user] = model.calls[0]!.messages;
    expect(system?.text).toMatch(/Never invent, guess/);
    expect(user?.text).toContain(APPLICATION_ID);
    expect(user?.text).toContain('Arriving in Delhi on 2026-09-15.');
  });

  it('rejects answers that break business rules', async () => {
    const { vault, consent } = await makeVault();
    const application = await validApplication(vault);
    application.page_3.expiry_date = '2026-12-01';
    const model = fakeModel().respondWithTools([{ name: 'submit_application', args: application }]);

    const agent = new VisaAgentOrchestrator({ vault, model, now: () => NOW });
    const run = agent.processApplication(consent, { applicationId: APPLICATION_ID });
    await expect(run).rejects.toBeInstanceOf(ApplicationValidationError);
    await expect(run).rejects.toMatchObject({
      errors: ['page_3.expiry_date: passport must be valid for at least 6 months after arrival']
    });
  });

  it('rejects an answer for a different application ID', async () => {
    const { vault, consent } = await makeVault();
    const application = await validApplication(vault);
    const model = fakeModel().respondWithTools([{ name: 'submit_application', args: application }]);

    const agent = new VisaAgentOrchestrator({ vault, model, now: () => NOW });
    await expect(
      agent.processApplication(consent, { applicationId: crypto.randomUUID() })
    ).rejects.toThrow(/application_id/);
  });

  it('refuses to start with an expired consent token', async () => {
    const { vault, consent } = await makeVault();
    const model = fakeModel();
    const later = new Date(consent.expiresAt.getTime() + 1);

    const agent = new VisaAgentOrchestrator({ vault, model, now: () => later });
    await expect(agent.processApplication(consent)).rejects.toThrow(/expired/);
    expect(model.callCount).toBe(0);
  });

  it('fills a single page', async () => {
    const { vault, consent } = await makeVault();
    const application = await validApplication(vault);
    const model = fakeModel().respondWithTools([
      { name: 'submit_page_3', args: application.page_3 }
    ]);

    const agent = new VisaAgentOrchestrator({ vault, model, now: () => NOW });
    await expect(agent.fillPage(3, consent)).resolves.toEqual(application.page_3);
  });
});
