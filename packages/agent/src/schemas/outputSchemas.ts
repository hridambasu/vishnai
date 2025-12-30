/*
Structured Output Schemas for Visa Application Pages

These Zod schemas define the exact structure expected for each page
of the visa application. The AI agent will use these to generate
type-safe, validated outputs.
*/

import { z } from 'zod';

// Page 1: Application Registration
export const Page1Schema = z.object({
  application_id: z.string().uuid(),
  visa_service: z.enum([
    'eTourist',
    'eBusiness',
    'eMedical',
    'eConference',
    'eMedicalAttendant'
  ]),
  passport_type: z.string(),
  nationality: z.string(),
  port_of_arrival: z.string(),
  expected_arrival_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
  dob_commitment: z.string(),
  email_commitment: z.string()
});

export type Page1Output = z.infer<typeof Page1Schema>;

// Page 2: Applicant Details
export const Page2Schema = z.object({
  surname: z.string(),
  given_names: z.string(),
  previous_name: z.string().optional(),
  gender: z.string(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  birth_city: z.string(),
  birth_country: z.string(),
  citizenship_id: z.string(),
  religion: z.string().optional(),
  education: z.string().optional()
});

export type Page2Output = z.infer<typeof Page2Schema>;

// Page 3: Passport Details
export const Page3Schema = z.object({
  passport_number: z.string(),
  place_of_issue: z.string(),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  other_passport_held: z.boolean()
});

export type Page3Output = z.infer<typeof Page3Schema>;

// Page 4: Contact Information (placeholder - not in original schemas)
export const Page4Schema = z.object({
  email: z.string().email(),
  phone: z.string(),
  address: z.string(),
  city: z.string(),
  country: z.string(),
  postal_code: z.string()
});

export type Page4Output = z.infer<typeof Page4Schema>;

// Page 5: Security Questions
export const Page5Schema = z.object({
  questions: z.array(
    z.object({
      question_id: z.string(),
      answer: z.enum(['yes', 'no']),
      details_ciphertext: z.string().optional()
    })
  )
});

export type Page5Output = z.infer<typeof Page5Schema>;

// Complete Application Output
export const ApplicationOutputSchema = z.object({
  page_1: Page1Schema,
  page_2: Page2Schema,
  page_3: Page3Schema,
  page_4: Page4Schema.optional(),
  page_5: Page5Schema
});

export type ApplicationOutput = z.infer<typeof ApplicationOutputSchema>;

