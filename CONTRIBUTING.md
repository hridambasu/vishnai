# Contributing

Thanks for your interest in improving this project.

## Setup

```bash
corepack enable
pnpm install
pnpm build
pnpm test
```

Node.js 22.10 or later is required. The pinned pnpm version is installed by Corepack.

## Workflow

1. Open an issue first for anything larger than a small fix, so the approach can be agreed.
2. Create a branch from `main`.
3. Make your change with tests. New behaviour in TypeScript needs a Vitest test next to the package's other tests; contract changes need a Mocha test in `packages/contracts/test`.
4. Run `pnpm check` (format, lint, build, typecheck and test, the same as CI).
5. Open a pull request describing what changed and why.

## Conventions

- TypeScript is strict, ESM-only and uses `.js` extensions in relative imports.
- Formatting is Prettier (including Solidity); run `pnpm format`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(agent): ...`, `fix(contracts): ...`.
- If you change a JSON Schema, update its example in `packages/schemas/examples` and keep the matching TypeScript types in step.
- Contracts use custom errors, emit an event for every state change and restrict privileged functions with roles.
- Never commit secrets. `.env` is ignored; document new variables in `.env.example`.

## Reporting security issues

Do not open public issues for vulnerabilities. See [SECURITY.md](SECURITY.md).
