# Examples

Build the workspace first (`pnpm build` at the repository root).

| Command                   | What it shows                                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm example:quickstart` | Encrypting fields, issuing consent, a refused out-of-scope read, revealing a commitment and deriving a signed claim. No API key needed. |
| `pnpm example:agent`      | The agent filling a full application from a sample vault, then the page commitments for the registry. Needs `OPENAI_API_KEY` in `.env`. |
