/** Thrown when the agent's final answer fails schema or business-rule validation. */
export class ApplicationValidationError extends Error {
  override readonly name = 'ApplicationValidationError';

  constructor(readonly errors: string[]) {
    super(`Application failed validation:\n- ${errors.join('\n- ')}`);
  }
}
