/*
Visa Agent Orchestrator

Main orchestrator using LangChain to coordinate the visa application process.
*/

import { ChatOpenAI } from '@langchain/openai';
import { AgentExecutor, createReactAgent } from 'langchain/agents/react';
import { DataVault, type Consent } from '@vault/vault-client';
import { generateSigningKeyPair } from '@vault/crypto';
import { createVaultAccessTool, createVaultListTool } from './tools/vaultTool';
import { createFormFillerTool } from './tools/formFillerTool';
import { createValidatorTool } from './tools/validatorTool';
import { createChainTool } from './tools/chainTool';
import { ApplicationOutput, ApplicationOutputSchema } from './schemas/outputSchemas';
import { SYSTEM_PROMPT } from './prompts/visaAgent';

export interface VisaAgentConfig {
  vault: DataVault;
  openAIApiKey: string;
  modelName?: string;
}

export class VisaAgentOrchestrator {
  private vault: DataVault;
  private llm: ChatOpenAI;
  private executor: AgentExecutor | null = null;
  private signingKey: CryptoKey | null = null;

  constructor(config: VisaAgentConfig) {
    this.vault = config.vault;
    this.llm = new ChatOpenAI({
      openAIApiKey: config.openAIApiKey,
      modelName: config.modelName || 'gpt-4-turbo-preview',
      temperature: 0.1 // Low temperature for consistent, accurate form filling
    });

    // Initialize signing key for consent
    this.initializeSigningKey();
  }

  private async initializeSigningKey() {
    const keyPair = await generateSigningKeyPair();
    this.signingKey = keyPair.privateKey;
  }

  private async createTools() {
    if (!this.signingKey) {
      await this.initializeSigningKey();
    }

    return [
      createVaultAccessTool({
        vault: this.vault,
        signingKey: this.signingKey!
      }),
      createVaultListTool({ vault: this.vault }),
      createFormFillerTool(),
      createValidatorTool(),
      createChainTool()
    ];
  }

  private async initializeAgent() {
    const tools = await this.createTools();
    
    // Create ReAct agent
    const agent = await createReactAgent({
      llm: this.llm,
      tools,
      systemMessage: SYSTEM_PROMPT
    });

    this.executor = new AgentExecutor({
      agent,
      tools,
      maxIterations: 50,
      verbose: true
    });
  }

  /**
   * Process a complete visa application
   * @param userConsent - User's consent for accessing vault fields
   * @returns Complete application output with all pages
   */
  async processApplication(
    userConsent: Consent
  ): Promise<ApplicationOutput> {
    if (!this.executor) {
      await this.initializeAgent();
    }

    // Create initial prompt
    const prompt = `Please fill out the complete visa application form.
Access the user's data from the vault using the provided consent.
Fill each page (1-5) systematically and validate before finalizing.

User consent purpose: ${userConsent.purpose}
Allowed fields: ${userConsent.fields.join(', ')}`;

    // Execute agent
    const result = await this.executor!.invoke({
      input: prompt
    });

    // Parse and validate output
    const output = typeof result.output === 'string' 
      ? JSON.parse(result.output) 
      : result.output;
    const validated = ApplicationOutputSchema.parse(output);

    return validated;
  }

  /**
   * Fill a specific page of the application
   * @param pageNumber - Page number (1-5)
   * @param userConsent - User's consent
   * @returns Page output
   */
  async fillPage(
    pageNumber: number,
    userConsent: Consent
  ): Promise<Record<string, any>> {
    if (!this.executor) {
      await this.initializeAgent();
    }

    const prompt = `Fill page ${pageNumber} of the visa application.
Access required fields from the vault using consent.
Validate the output against the page schema.`;

    const result = await this.executor!.invoke({
      input: prompt
    });

    const output = typeof result.output === 'string'
      ? JSON.parse(result.output)
      : result.output;

    return output;
  }
}

