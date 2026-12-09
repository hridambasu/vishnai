/**
 * Structured output for each page of the visa application.
 *
 * These schemas describe the plaintext form values the agent submits to the
 * form. Commitment fields carry hashes taken from the vault, never the
 * underlying values. The agent's final answer is validated against
 * {@link ApplicationOutputSchema}.
 */
import { z } from 'zod';

export const VISA_SERVICES = [
  'eTourist',
  'eBusiness',
  'eMedical',
  'eConference',
  'eMedicalAttendant'
] as const;

export const PASSPORT_TYPES = ['ordinary', 'diplomatic', 'official'] as const;

const isoDate = z.iso.date().describe('Calendar date, YYYY-MM-DD');
const commitmentHash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected a 0x-prefixed 32-byte hash')
  .describe('Commitment hash taken from the vault (vault_get_commitment)');
const countryCode = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Expected an ISO 3166-1 alpha-3 country code')
  .describe('ISO 3166-1 alpha-3 country code, e.g. GBR');
const nonEmpty = z.string().trim().min(1);

/** Page 1: application registration. */
export const Page1Schema = z.object({
  application_id: z.uuid().describe('Application UUID supplied by the caller'),
  visa_service: z.enum(VISA_SERVICES),
  passport_type: z.enum(PASSPORT_TYPES),
  nationality: countryCode,
  port_of_arrival: nonEmpty,
  expected_arrival_date: isoDate,
  dob_commitment: commitmentHash,
  email_commitment: commitmentHash
});

/** Page 2: applicant details. */
export const Page2Schema = z.object({
  surname: nonEmpty,
  given_names: nonEmpty,
  previous_name: z.string().optional(),
  gender: nonEmpty,
  dob: isoDate,
  birth_city: nonEmpty,
  birth_country: countryCode,
  citizenship_id: nonEmpty,
  religion: z.string().optional(),
  education: z.string().optional()
});

/** Page 3: passport details. */
export const Page3Schema = z.object({
  passport_number: z
    .string()
    .regex(/^[A-Z0-9]{6,12}$/, 'Expected 6-12 upper-case letters or digits'),
  place_of_issue: nonEmpty,
  issue_date: isoDate,
  expiry_date: isoDate,
  other_passport_held: z.boolean()
});

/** Page 4: contact details. */
export const Page4Schema = z.object({
  email: z.email(),
  phone: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/, 'Expected an E.164 phone number, e.g. +442071234567'),
  address: nonEmpty,
  city: nonEmpty,
  country: countryCode,
  postal_code: nonEmpty
});

/** One answer on page 5. A "yes" must be explained. */
export const SecurityAnswerSchema = z
  .object({
    question_id: nonEmpty,
    answer: z.enum(['yes', 'no']),
    details: z.string().optional()
  })
  .refine((q) => q.answer === 'no' || (q.details?.trim().length ?? 0) > 0, {
    message: 'Details are required when the answer is "yes"',
    path: ['details']
  });

/** Page 5: security questions. */
export const Page5Schema = z.object({
  questions: z.array(SecurityAnswerSchema).min(1)
});

/** The complete application, returned as the agent's final answer. */
export const ApplicationOutputSchema = z
  .object({
    page_1: Page1Schema,
    page_2: Page2Schema,
    page_3: Page3Schema,
    page_4: Page4Schema,
    page_5: Page5Schema
  })
  .meta({
    title: 'submit_application',
    description: 'Submit the completed, validated visa application (all five pages).'
  });

export const PAGE_SCHEMAS = {
  1: Page1Schema,
  2: Page2Schema,
  3: Page3Schema,
  4: Page4Schema,
  5: Page5Schema
} as const;

export type PageNumber = keyof typeof PAGE_SCHEMAS;
export const PAGE_NUMBERS = [1, 2, 3, 4, 5] as const satisfies readonly PageNumber[];

export type Page1Output = z.infer<typeof Page1Schema>;
export type Page2Output = z.infer<typeof Page2Schema>;
export type Page3Output = z.infer<typeof Page3Schema>;
export type Page4Output = z.infer<typeof Page4Schema>;
export type Page5Output = z.infer<typeof Page5Schema>;
export type PageOutput<P extends PageNumber> = z.infer<(typeof PAGE_SCHEMAS)[P]>;
export type ApplicationOutput = z.infer<typeof ApplicationOutputSchema>;

/** Formats Zod issues as `path: message` strings. */
export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) =>
    issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
  );
}
