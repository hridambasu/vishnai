import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { Consent } from '@vault/crypto';
import type { DataVault } from '@vault/vault-client';
import { createAgent, modelCallLimitMiddleware, toolStrategy } from 'langchain';
import type { z } from 'zod';

import { ApplicationValidationError } from './errors.js';
import { PAGE_INSTRUCTIONS, SYSTEM_PROMPT, applicationRequest } from './prompts.js';
import {
  ApplicationOutputSchema,
  PAGE_SCHEMAS,
  formatIssues,
  type ApplicationOutput,
  type PageNumber,
  type PageOutput
} from './schemas.js';
import { createFormFillerTool, createValidatorTool } from './tools/formTools.js';
import { createVaultTools } from './tools/vaultTools.js';
import { validateApplication, type ValidationOptions } from './validation.js';

export interface VisaAgentConfig {
  /** The applicant's vault. The agent reads it only through the consent passed to each run. */
  vault: DataVault;
  /** Any LangChain chat model that supports tool calling. */
  model: BaseChatModel;
  /** Maximum model calls per run before the run is aborted. Defaults to 30. */
  maxModelCalls?: number;
  /** Business-rule options (minimum age, passport validity, clock). */
  validation?: Omit<ValidationOptions, 'now'>;
  /** Clock, injectable for tests. */
  now?: () => Date;
}

export interface RunOptions {
  /** Extra instructions from the applicant, e.g. travel dates not stored in the vault. */
  instructions?: string;
  signal?: AbortSignal;
}

export interface ApplicationRunOptions extends RunOptions {
  /** Application UUID. A random one is generated when omitted. */
  applicationId?: string;
}

/**
 * Coordinates a LangChain tool-calling agent that fills the visa application
 * from a consent-scoped view of the applicant's vault.
 *
 * The final answer is structured output, re-validated here against the
 * schemas and business rules before it is returned.
 */
export class VisaAgentOrchestrator {
  readonly #vault: DataVault;
  readonly #model: BaseChatModel;
  readonly #maxModelCalls: number;
  readonly #validation: Omit<ValidationOptions, 'now'>;
  readonly #now: () => Date;

  constructor(config: VisaAgentConfig) {
    this.#vault = config.vault;
    this.#model = config.model;
    this.#maxModelCalls = config.maxModelCalls ?? 30;
    this.#validation = config.validation ?? {};
    this.#now = config.now ?? (() => new Date());
  }

  /**
   * Fills, validates and returns the complete application.
   *
   * @throws {ApplicationValidationError} if the agent's answer is invalid.
   */
  async processApplication(
    consent: Consent,
    options: ApplicationRunOptions = {}
  ): Promise<ApplicationOutput> {
    const applicationId = options.applicationId ?? crypto.randomUUID();
    const request = applicationRequest({
      applicationId,
      purpose: consent.purpose,
      instructions: options.instructions
    });

    const raw = await this.#run(consent, ApplicationOutputSchema, request, options.signal);
    const report = validateApplication(raw, this.#validationOptions());
    if (!report.valid || report.application === undefined) {
      throw new ApplicationValidationError(report.errors);
    }
    if (report.application.page_1.application_id !== applicationId) {
      throw new ApplicationValidationError([
        `page_1.application_id: expected ${applicationId}, got ${report.application.page_1.application_id}`
      ]);
    }
    return report.application;
  }

  /**
   * Fills and returns a single page.
   *
   * @throws {ApplicationValidationError} if the agent's answer is invalid.
   */
  async fillPage<P extends PageNumber>(
    page: P,
    consent: Consent,
    options: ApplicationRunOptions = {}
  ): Promise<PageOutput<P>> {
    const schema = PAGE_SCHEMAS[page];
    const request = [
      PAGE_INSTRUCTIONS[page],
      page === 1 && options.applicationId ? `Use application_id ${options.applicationId}.` : '',
      options.instructions ? `Additional instructions:\n${options.instructions}` : '',
      `Check the page with fill_form_page, then submit it.`
    ]
      .filter(Boolean)
      .join('\n\n');

    const titled = schema.meta({
      title: `submit_page_${page}`,
      description: `Submit the completed page ${page}.`
    });
    const raw = await this.#run(consent, titled, request, options.signal);
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      throw new ApplicationValidationError(formatIssues(parsed.error));
    }
    return parsed.data as PageOutput<P>;
  }

  #validationOptions(): ValidationOptions {
    return { ...this.#validation, now: this.#now() };
  }

  async #run(
    consent: Consent,
    schema: z.ZodObject,
    request: string,
    signal: AbortSignal | undefined
  ): Promise<unknown> {
    if (consent.expiresAt.getTime() <= this.#now().getTime()) {
      throw new Error('Consent token has expired');
    }

    const tools: StructuredToolInterface[] = [
      ...createVaultTools({ vault: this.#vault, consent }),
      createFormFillerTool(),
      createValidatorTool(() => this.#validationOptions())
    ];
    const agent = createAgent({
      model: this.#model,
      tools,
      systemPrompt: SYSTEM_PROMPT,
      responseFormat: toolStrategy(schema),
      middleware: [
        modelCallLimitMiddleware({ runLimit: this.#maxModelCalls, exitBehavior: 'error' })
      ]
    });

    const result = await agent.invoke(
      { messages: [{ role: 'user', content: request }] },
      { signal }
    );
    return result.structuredResponse;
  }
}
