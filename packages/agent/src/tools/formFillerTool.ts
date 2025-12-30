/*
Form Filler Tool for AI Agent

Validates and structures form data according to page schemas.
*/

import { tool } from '@langchain/core/tools';
import { z, ZodError } from 'zod';
import { ZodIssue } from 'zod';
import {
  Page1Schema,
  Page2Schema,
  Page3Schema,
  Page4Schema,
  Page5Schema,
  type Page1Output,
  type Page2Output,
  type Page3Output,
  type Page4Output,
  type Page5Output
} from '../schemas/outputSchemas';

export function createFormFillerTool() {
  return tool(
    async ({
      pageNumber,
      data
    }: {
      pageNumber: number;
      data: Record<string, any>;
    }) => {
      try {
        let validated: any;

        switch (pageNumber) {
          case 1:
            validated = Page1Schema.parse(data);
            break;
          case 2:
            validated = Page2Schema.parse(data);
            break;
          case 3:
            validated = Page3Schema.parse(data);
            break;
          case 4:
            validated = Page4Schema.parse(data);
            break;
          case 5:
            validated = Page5Schema.parse(data);
            break;
          default:
            return {
              success: false,
              error: `Invalid page number: ${pageNumber}. Must be 1-5.`
            };
        }

        return {
          success: true,
          pageNumber,
          data: validated
        };
      } catch (error: unknown) {
        if (error instanceof z.ZodError) {
          return {
            success: false,
            pageNumber,
            error: 'Validation failed',
            details: (error as ZodError).errors as ZodIssue[]
          };
        }
        return {
            success: false,
          pageNumber,
          error: error instanceof Error ? error.message : 'Unknown error'
        };
      }
    },
    {
      name: 'fill_form_page',
      description:
        'Fill and validate a specific page of the visa application form. Validates data against the page schema.',
      schema: z.object({
        pageNumber: z
          .number()
          .min(1)
          .max(5)
          .describe('The page number to fill (1-5)'),
        data: z
          .record(z.any())
          .describe('The form data to validate and structure')
      })
    }
  );
}

