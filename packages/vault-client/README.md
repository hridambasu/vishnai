Design Principles (Non-Negotiable)

- No plaintext persistence
- No server dependency
- No implicit access

- Field-level encryption
- Explicit consent
- Deterministic behavior
- Storage-agnostic

If a function accepts string, it must be inside the DataVault.
Everywhere else accepts only EncryptedField or Claim.