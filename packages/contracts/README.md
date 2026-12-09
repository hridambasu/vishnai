# @vault/contracts

Solidity contracts for the on-chain side of the application: commitments, the application registry, the utility token and agent staking. Built with Hardhat 3 and OpenZeppelin Contracts 5.

| Contract              | Description                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `CommitReveal`        | Per-user field commitments `keccak256(value ‖ salt)`. `verify` checks an opening off-chain; `reveal` publishes it.   |
| `ApplicationRegistry` | Fees, lifecycle (`Pending → Submitted → UnderReview → Approved/Rejected`, or `Cancelled`) and five page commitments. |
| `VisaToken`           | ERC-20 + EIP-2612 permits; fee-discount helper (10% per token, capped at 50%).                                       |
| `AgentStaking`        | Staking with cooldown, role-gated slashing to a treasury and rewards from a funded pool.                             |

## Commands

```bash
pnpm build          # compile (solc 0.8.28 from the npm package; set SOLC_PATH for a native binary)
pnpm test           # Mocha + ethers tests, including compatibility with @vault/crypto commitments
pnpm node           # local Hardhat node
pnpm deploy:local   # deploy everything with Hardhat Ignition to localhost
```

Override deployment parameters with `--parameters ignition/parameters.example.json`.

## Roles

| Contract              | Role                 | Can                                                  |
| --------------------- | -------------------- | ---------------------------------------------------- |
| `ApplicationRegistry` | `DEFAULT_ADMIN_ROLE` | Set the fee, withdraw fees, manage roles             |
| `ApplicationRegistry` | `AUTHORITY_ROLE`     | `startReview`, `decide`                              |
| `AgentStaking`        | `DEFAULT_ADMIN_ROLE` | Set minimum stake, slash rate, cooldown and treasury |
| `AgentStaking`        | `SLASHER_ROLE`       | `slash`                                              |
| `AgentStaking`        | `REWARDER_ROLE`      | `reward`                                             |
| `VisaToken`           | owner                | `mint`                                               |

All contracts use custom errors and emit events for every state change.
