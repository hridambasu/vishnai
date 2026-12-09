/**
 * Form tools: let the agent check its own work against the page schemas and
 * business rules before it submits.
 */
import { tool } from 'langchain';
import { z } from 'zod';

import { PAGE_SCHEMAS, formatIssues } from '../schemas.js';
import { validateApplication, type ValidationOptions } from '../validation.js';

/** Creates `fill_form_page`. */
export function createFormFillerTool() {
  return tool(
    async ({ page, data }) => {
      const result = PAGE_SCHEMAS[page as keyof typeof PAGE_SCHEMAS].safeParse(data);
      return JSON.stringify(
        result.success
          ? { page, valid: true, data: result.data }
          : { page, valid: false, errors: formatIssues(result.error) }
      );
    },
    {
      name: 'fill_form_page',
      description:
        'Check the values for one page of the visa application (1-5) against its schema. Returns the normalised page or a list of problems.',
      schema: z.object({
        page: z.number().int().min(1).max(5).describe('Page number, 1-5'),
        data: z.record(z.string(), z.unknown()).describe('Field values for the page')
      })
    }
  );
}

/** Creates `validate_application`. */
export function createValidatorTool(options: ValidationOptions | (() => ValidationOptions) = {}) {
  return tool(
    async ({ application }) => {
      const resolved = typeof options === 'function' ? options() : options;
      const { valid, errors } = validateApplication(application, resolved);
      return JSON.stringify({ valid, errors });
    },
    {
      name: 'validate_application',
      description:
        'Validate the complete application (page_1 to page_5) against the schemas and business rules: passport validity after arrival, minimum age, date ordering.',
      schema: z.object({
        application: z
          .record(z.string(), z.unknown())
          .describe('Object with keys page_1, page_2, page_3, page_4 and page_5')
      })
    }
  );
}
