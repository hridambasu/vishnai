Overall Directory Structure

onchain-v1/
├── packages/
│   ├── crypto/              # Cryptographic primitives
│   │   ├── src/
│   │   │   ├── encrypt.ts
│   │   │   ├── commit.ts
│   │   │   ├── keys.ts
│   │   │   ├── signatures.ts    # NEW: Ed25519/ECDSA signing
│   │   │   ├── zk/              # NEW: ZK proof helpers
│   │   │   │   └── poseidon.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── vault-client/        # Core vault SDK
│   │   ├── src/
│   │   │   ├── DataVault.ts
│   │   │   ├── consent/
│   │   │   ├── claims/
│   │   │   ├── storage/
│   │   │   │   ├── StorageAdapter.ts
│   │   │   │   ├── MemoryAdapter.ts
│   │   │   │   ├── IndexedDBAdapter.ts  # NEW
│   │   │   │   └── IPFSAdapter.ts       # NEW
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── contracts/           # NEW: Smart contracts
│   │   ├── src/
│   │   │   ├── CommitReveal.sol
│   │   │   ├── ApplicationRegistry.sol
│   │   │   ├── VisaToken.sol
│   │   │   └── ClaimVerifier.sol
│   │   ├── hardhat.config.ts
│   │   └── package.json
│   │
│   ├── agent/               # NEW: AI agent
│   │   ├── src/
│   │   │   ├── orchestrator.ts
│   │   │   ├── tools/
│   │   │   │   ├── vaultTool.ts
│   │   │   │   ├── formFillerTool.ts
│   │   │   │   └── validatorTool.ts
│   │   │   ├── prompts/
│   │   │   │   └── visaAgent.ts
│   │   │   ├── schemas/
│   │   │   │   └── outputSchemas.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── schemas/             # JSON schemas + generated types
│       ├── src/
│       │   ├── schemas/
│       │   └── generated/
│       ├── package.json
│       └── tsconfig.json
│
├── apps/                    # NEW: Applications
│   └── web/                 # Frontend app
│
├── package.json             # Workspace root
├── tsconfig.base.json       # Shared TS config
├── turbo.json               # Monorepo build
└── README.md