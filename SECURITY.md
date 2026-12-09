# Security policy

## Status

This repository is a research prototype. The cryptography and the smart contracts have **not** been independently audited. Do not use them to protect real personal data or real funds without a review.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/hridambasu/onchain-v1/security/advisories/new) rather than in a public issue. Include:

- the affected package and version or commit;
- a description of the issue and its impact;
- steps or a test case to reproduce it.

You should receive a reply within a week. Fixes are released as soon as practical, and reporters are credited unless they prefer otherwise.

## Scope

In scope: the packages in this repository (`@vault/crypto`, `@vault/vault-client`, `@vault/agent`, `@vault/contracts`, `@vault/schemas`).

Known limitations that are documented by design, such as the model provider seeing consented values or consent tokens being bearer tokens, are described in [docs/architecture.md](docs/architecture.md#threat-model-and-limitations). Reports that show a practical impact beyond what is documented there are welcome.
