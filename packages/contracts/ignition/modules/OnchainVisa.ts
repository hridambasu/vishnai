import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

/**
 * Deploys the full contract suite. Every parameter can be overridden with
 * `--parameters`, e.g. `ignition/parameters.example.json`.
 */
export default buildModule('OnchainVisa', (m) => {
  const admin = m.getAccount(0);

  const applicationFee = m.getParameter('applicationFee', 10_000_000_000_000_000n); // 0.01 ETH
  const minimumStake = m.getParameter('minimumStake', 1_000n * 10n ** 18n);
  const slashBps = m.getParameter('slashBps', 1_000); // 10%
  const unstakeCooldown = m.getParameter('unstakeCooldown', 7n * 24n * 60n * 60n);
  const treasury = m.getParameter('treasury', admin);

  const visaToken = m.contract('VisaToken', [admin]);
  const commitReveal = m.contract('CommitReveal');
  const applicationRegistry = m.contract('ApplicationRegistry', [admin, applicationFee]);
  const agentStaking = m.contract('AgentStaking', [
    admin,
    visaToken,
    minimumStake,
    slashBps,
    unstakeCooldown,
    treasury
  ]);

  return { visaToken, commitReveal, applicationRegistry, agentStaking };
});
