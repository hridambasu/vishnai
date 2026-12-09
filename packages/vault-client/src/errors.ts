export type ConsentFailure = 'not-covered' | 'expired' | 'invalid-signature';

/** Thrown when a consent token does not authorise the requested access. */
export class ConsentError extends Error {
  override readonly name = 'ConsentError';

  constructor(
    readonly fieldId: string,
    readonly reason: ConsentFailure
  ) {
    const detail = {
      'not-covered': 'is not covered by the consent token',
      expired: 'was requested with an expired consent token',
      'invalid-signature': 'was requested with a consent token that has an invalid signature'
    }[reason];
    super(`Access to field "${fieldId}" denied: field ${detail}`);
  }
}

/** Thrown when a requested field does not exist in the vault. */
export class FieldNotFoundError extends Error {
  override readonly name = 'FieldNotFoundError';

  constructor(readonly fieldId: string) {
    super(`Field "${fieldId}" not found`);
  }
}
