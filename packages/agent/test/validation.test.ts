import { beforeAll, describe, expect, it } from 'vitest';

import {
  Page4Schema,
  Page5Schema,
  validateApplication,
  type ApplicationOutput
} from '../src/index.js';
import { NOW, makeVault, validApplication } from './fixtures.js';

let application: ApplicationOutput;

beforeAll(async () => {
  const { vault } = await makeVault();
  application = await validApplication(vault);
});

function withChanges(changes: (draft: ApplicationOutput) => void): ApplicationOutput {
  const draft = structuredClone(application);
  changes(draft);
  return draft;
}

describe('page schemas', () => {
  it('requires details for "yes" answers', () => {
    const result = Page5Schema.safeParse({
      questions: [{ question_id: 'refused_entry', answer: 'yes' }]
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['questions', 0, 'details']);
  });

  it('requires E.164 phone numbers', () => {
    const page4 = { ...application.page_4, phone: '020 7123 4567' };
    expect(Page4Schema.safeParse(page4).success).toBe(false);
  });
});

describe('validateApplication', () => {
  it('accepts a valid application', () => {
    const report = validateApplication(application, { now: NOW });
    expect(report).toEqual({ valid: true, errors: [], application });
  });

  it('reports schema problems with paths', () => {
    const report = validateApplication(
      withChanges((d) => {
        d.page_1.dob_commitment = '1990-01-01';
        d.page_3.expiry_date = '2031-02-30';
      }),
      { now: NOW }
    );
    expect(report.valid).toBe(false);
    expect(report.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^page_1\.dob_commitment:/),
        expect.stringMatching(/^page_3\.expiry_date:/)
      ])
    );
  });

  it('rejects non-objects', () => {
    expect(validateApplication(null).valid).toBe(false);
  });

  it('requires six months of passport validity after arrival', () => {
    const report = validateApplication(
      withChanges((d) => {
        d.page_3.expiry_date = '2027-03-14';
      }),
      { now: NOW }
    );
    expect(report.errors).toEqual([
      'page_3.expiry_date: passport must be valid for at least 6 months after arrival'
    ]);

    const borderline = withChanges((d) => {
      d.page_3.expiry_date = '2027-03-15';
    });
    expect(validateApplication(borderline, { now: NOW }).valid).toBe(true);
  });

  it('clamps month arithmetic to the end of the month', () => {
    const app = withChanges((d) => {
      d.page_1.expected_arrival_date = '2026-08-31';
      d.page_3.expiry_date = '2027-02-28';
    });
    expect(validateApplication(app, { now: NOW }).valid).toBe(true);
  });

  it('enforces the minimum age on the arrival date', () => {
    const turns18AfterArrival = withChanges((d) => {
      d.page_2.dob = '2008-09-16';
    });
    expect(validateApplication(turns18AfterArrival, { now: NOW }).errors).toEqual([
      'page_2.dob: applicant must be at least 18 on the arrival date'
    ]);

    const turns18OnArrival = withChanges((d) => {
      d.page_2.dob = '2008-09-15';
    });
    expect(validateApplication(turns18OnArrival, { now: NOW }).valid).toBe(true);
    expect(validateApplication(turns18AfterArrival, { now: NOW, minimumAge: 0 }).valid).toBe(true);
  });

  it('checks date ordering', () => {
    const report = validateApplication(
      withChanges((d) => {
        d.page_1.expected_arrival_date = '2026-05-01';
        d.page_3.issue_date = '2026-07-01';
      }),
      { now: NOW }
    );
    expect(report.errors).toEqual(
      expect.arrayContaining([
        'page_1.expected_arrival_date: must be in the future',
        'page_3.issue_date: cannot be in the future'
      ])
    );
  });
});
