/**
 * Business rules that go beyond the per-field schemas.
 */
import { ApplicationOutputSchema, formatIssues, type ApplicationOutput } from './schemas.js';

export interface ValidationOptions {
  /** Reference date for "in the future" checks. Defaults to now. */
  now?: Date;
  /** Minimum applicant age on the arrival date. Defaults to 18. */
  minimumAge?: number;
  /** Months the passport must remain valid after arrival. Defaults to 6. */
  minimumPassportValidityMonths?: number;
}

export interface ValidationReport {
  valid: boolean;
  errors: string[];
  /** The parsed application when the schema check passed. */
  application?: ApplicationOutput;
}

interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number;
}

function parseDate(value: string): CalendarDate {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

function toOrdinal(date: CalendarDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

function addMonths(date: CalendarDate, months: number): CalendarDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(date.day, lastDay) };
}

function ageOn(dob: CalendarDate, on: CalendarDate): number {
  const hadBirthday = on.month > dob.month || (on.month === dob.month && on.day >= dob.day);
  return on.year - dob.year - (hadBirthday ? 0 : 1);
}

function today(now: Date): CalendarDate {
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() };
}

/**
 * Validates a complete application: schema first, then cross-field rules.
 * Never throws; problems are returned in `errors`.
 */
export function validateApplication(
  input: unknown,
  options: ValidationOptions = {}
): ValidationReport {
  const parsed = ApplicationOutputSchema.safeParse(input);
  if (!parsed.success) {
    return { valid: false, errors: formatIssues(parsed.error) };
  }

  const application = parsed.data;
  const minimumAge = options.minimumAge ?? 18;
  const validityMonths = options.minimumPassportValidityMonths ?? 6;
  const current = today(options.now ?? new Date());

  const arrival = parseDate(application.page_1.expected_arrival_date);
  const dob = parseDate(application.page_2.dob);
  const issued = parseDate(application.page_3.issue_date);
  const expiry = parseDate(application.page_3.expiry_date);
  const errors: string[] = [];

  if (toOrdinal(arrival) <= toOrdinal(current)) {
    errors.push('page_1.expected_arrival_date: must be in the future');
  }
  if (toOrdinal(dob) >= toOrdinal(arrival)) {
    errors.push('page_2.dob: must be before the arrival date');
  } else if (ageOn(dob, arrival) < minimumAge) {
    errors.push(`page_2.dob: applicant must be at least ${minimumAge} on the arrival date`);
  }
  if (toOrdinal(issued) > toOrdinal(current)) {
    errors.push('page_3.issue_date: cannot be in the future');
  }
  if (toOrdinal(issued) >= toOrdinal(expiry)) {
    errors.push('page_3.expiry_date: must be after the issue date');
  }
  if (toOrdinal(expiry) < toOrdinal(addMonths(arrival, validityMonths))) {
    errors.push(
      `page_3.expiry_date: passport must be valid for at least ${validityMonths} months after arrival`
    );
  }

  return { valid: errors.length === 0, errors, application };
}
