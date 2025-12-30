/*
Validation Tool for AI Agent

Validates complete application before submission.
*/

import { tool } from '@langchain/core/tools';
import { z, ZodError } from 'zod';
import { ZodIssue } from 'zod';
import { ApplicationOutputSchema } from '../schemas/outputSchemas';

export function createValidatorTool() {
  return tool(
    async ({ application }: { application: Record<string, any> }) => {
      try {
        const validated = ApplicationOutputSchema.parse(application);

        // Additional business logic validations
        const errors: string[] = [];

        // Check passport expiry is at least 6 months from arrival
        const arrivalDate = new Date(validated.page_1.expected_arrival_date);
        const expiryDate = new Date(validated.page_3.expiry_date);
        const sixMonthsLater = new Date(arrivalDate);
        sixMonthsLater.setMonth(sixMonthsLater.getMonth() + 6);

        if (expiryDate < sixMonthsLater) {
          errors.push(
            'Passport must be valid for at least 6 months from arrival date'
          );
        }

        // Check age is over 18 (if required)
        const dob = new Date(validated.page_2.dob);
        const age = (arrivalDate.getTime() - dob.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
        if (age < 18) {
          errors.push('Applicant must be at least 18 years old');
        }

        return {
          success: errors.length === 0,
          validated: errors.length === 0 ? validated : null,
          errors
        };
      } catch (error: unknown) {
        if (error instanceof z.ZodError) {
          return {
            success: false,
            error: 'Schema validation failed',
            details: (error as ZodError).errors as ZodIssue[]
          };
        }
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        };
      }
    },
    {
      name: 'validate_application',
      description:
        'Validate a complete visa application. Checks schema compliance and business rules.',
      schema: z.object({
        application: z
          .record(z.any())
          .describe('The complete application object with all pages')
      })
    }
  );
}

