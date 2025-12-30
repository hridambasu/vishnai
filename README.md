# OnChain Visa Agent V1

A privacy-focused, agentic system for automating visa applications with:
- **Field-level encryption** - No plaintext data persistence
- **Decentralized storage** - IPFS integration for encrypted data
- **On-chain commit-reveal** - Ethereum smart contracts for verification
- **AI agent automation** - LangChain-powered form filling
- **Token economy** - Hybrid payment system (tokens + stablecoins)

## Architecture

```
┌─────────────┐
│  Web App    │
└──────┬──────┘
       │
       ▼
┌─────────────┐     ┌─────────────┐
│  DataVault  │────▶│  IPFS       │
└──────┬──────┘     └─────────────┘
       │
       ▼
┌─────────────┐     ┌─────────────┐
│ AI Agent    │────▶│  Smart      │
│ (LangChain) │     │  Contracts  │
└─────────────┘     └─────────────┘
```

## Packages

### `@vault/crypto`
Core cryptographic primitives:
- AES-256-GCM field encryption
- HKDF key derivation
- Commit-reveal scheme (keccak256)
- Ed25519 signatures
- Poseidon hash (ZK-ready)

### `@vault/vault-client`
Main SDK for data vault operations:
- `DataVault` - Core vault class
- Storage adapters (Memory, IndexedDB, IPFS)
- Consent management
- Claim generation

### `@vault/agent`
AI agent for visa application automation:
- LangChain orchestrator
- Form filling tools
- Validation tools
- Structured output schemas

### `@vault/contracts`
Ethereum smart contracts:
- `CommitReveal.sol` - Commit-reveal verification
- `ApplicationRegistry.sol` - Application lifecycle
- `VisaToken.sol` - Utility token
- `AgentStaking.sol` - Agent reputation system

### `@vault/schemas`
JSON schemas and TypeScript type generation

## Getting Started

### Installation

```bash
npm install
```

### Build

```bash
npm run build
```

### Development

```bash
npm run dev
```

## Usage Example

```typescript
import { DataVault, IndexedDBAdapter } from '@vault/vault-client';
import { generateRootKey } from '@vault/crypto';
import { VisaAgentOrchestrator } from '@vault/agent';

// Initialize vault
const rootKey = await generateRootKey();
const vault = new DataVault(rootKey, new IndexedDBAdapter());

// Store user data
await vault.putField('passport_number', 'passport.v1', 'A12345678');
await vault.putField('dob', 'identity.dob.v1', '1990-01-01');

// Initialize AI agent
const agent = new VisaAgentOrchestrator({
  vault,
  openAIApiKey: process.env.OPENAI_API_KEY!
});

// Process application
const consent = {
  fields: ['passport_number', 'dob'],
  purpose: 'visa-application',
  expiresAt: new Date(Date.now() + 3600_000),
  signature: 'signed'
};

const application = await agent.processApplication(consent);
```

## Design Principles

- **No plaintext persistence** - All sensitive data encrypted
- **No server dependency** - Client-side encryption
- **Explicit consent** - Every access requires user consent
- **Field-level encryption** - Granular privacy control
- **Storage-agnostic** - Works with any storage backend
- **ZK-ready** - Commitments compatible with zero-knowledge proofs

## License

MIT
