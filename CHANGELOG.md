# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-09

First public release.

### Added

- `@vault/crypto`: per-field AES-256-GCM encryption with HKDF-derived keys and associated data; salted keccak256 commitments compatible with Solidity; Ed25519 consent tokens and signed claims; Poseidon hashing over BN254.
- `@vault/vault-client`: `DataVault` with signature-checked consent on every read, commitment reveals, signed derived claims, and memory, IndexedDB and IPFS (Pinata) storage adapters.
- `@vault/agent`: LangChain tool-calling agent with consent-scoped vault tools, Zod page schemas, business-rule validation, structured output and page commitments for the registry.
- `@vault/contracts`: role-gated `ApplicationRegistry` lifecycle with page commitments and `verifyPageReveal`; `CommitReveal` with off-chain `verify` and `revoke`; `AgentStaking` with unstaking cooldown, treasury slashing and a funded reward pool; `VisaToken` with EIP-2612 permits; Hardhat Ignition deployment module.
- `@vault/schemas`: draft 2020-12 schemas for every data-model object, generated TypeScript types, an Ajv validator and validated examples.
- Runnable examples, architecture documentation, CI, and contribution and security guidelines.

### Changed

- Moved the monorepo to pnpm workspaces, Turborepo 2, TypeScript ESM (NodeNext) and Hardhat 3.
- Replaced the informal data-model notes with JSON Schemas and validated examples.

### Fixed

- Root key generation, which used an algorithm WebCrypto cannot generate.
- Unsalted field commitments, which allowed low-entropy values to be recovered.
- Consent tokens whose signatures were never checked, and an agent that signed its own consent.
- A mismatch between the off-chain commitment format and `CommitReveal.reveal`.
- Unrestricted status changes, slashing and rewards in the contracts, rewards that could be paid out of other agents' stakes, and fees that could not be withdrawn.
- Package entry points that executed example code on import.
- JSON Schema references to a schema file that did not exist.
