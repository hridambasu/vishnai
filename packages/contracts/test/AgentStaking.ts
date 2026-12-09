import { expect } from 'chai';
import { parseEther } from 'ethers';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();

const MIN_STAKE = parseEther('1000');
const SLASH_BPS = 1_000; // 10%
const COOLDOWN = 7n * 24n * 60n * 60n;

describe('AgentStaking', function () {
  async function deploy() {
    const [admin, agent, slasher, rewarder, treasury, other] = await ethers.getSigners();
    const token = await ethers.deployContract('VisaToken', [admin!.address]);
    const staking = await ethers.deployContract('AgentStaking', [
      admin!.address,
      await token.getAddress(),
      MIN_STAKE,
      SLASH_BPS,
      COOLDOWN,
      treasury!.address
    ]);

    await staking.grantRole(await staking.SLASHER_ROLE(), slasher!.address);
    await staking.grantRole(await staking.REWARDER_ROLE(), rewarder!.address);
    for (const account of [agent!, other!]) {
      await token.transfer(account.address, parseEther('10000'));
      await token.connect(account).approve(await staking.getAddress(), ethers.MaxUint256);
    }
    await token.approve(await staking.getAddress(), ethers.MaxUint256);

    return {
      token,
      staking,
      admin: admin!,
      agent: agent!,
      slasher: slasher!,
      rewarder: rewarder!,
      treasury: treasury!,
      other: other!
    };
  }

  async function staked() {
    const fixture = await deploy();
    await fixture.staking.connect(fixture.agent).stake(parseEther('2000'));
    return fixture;
  }

  it('rejects invalid constructor arguments', async function () {
    const { token, admin } = await networkHelpers.loadFixture(deploy);
    const factory = await ethers.getContractFactory('AgentStaking');
    await expect(
      factory.deploy(admin.address, await token.getAddress(), 0, 10_001, 0, admin.address)
    ).to.be.revertedWithCustomError(factory, 'InvalidBps');
    await expect(
      factory.deploy(admin.address, await token.getAddress(), 0, 0, 0, ethers.ZeroAddress)
    ).to.be.revertedWithCustomError(factory, 'ZeroAddress');
  });

  describe('staking', function () {
    it('registers an agent on first stake', async function () {
      const { staking, token, agent } = await networkHelpers.loadFixture(deploy);

      await expect(staking.connect(agent).stake(MIN_STAKE))
        .to.emit(staking, 'Staked')
        .withArgs(agent.address, MIN_STAKE);

      expect(await staking.isActive(agent.address)).to.equal(true);
      expect(await staking.getAgents()).to.deep.equal([agent.address]);
      expect(await token.balanceOf(await staking.getAddress())).to.equal(MIN_STAKE);

      await staking.connect(agent).stake(1n);
      expect(await staking.agentCount()).to.equal(1n);
      expect((await staking.getAgent(agent.address)).stakedAmount).to.equal(MIN_STAKE + 1n);
    });

    it('enforces the minimum stake', async function () {
      const { staking, agent } = await networkHelpers.loadFixture(deploy);
      await expect(staking.connect(agent).stake(MIN_STAKE - 1n))
        .to.be.revertedWithCustomError(staking, 'BelowMinimumStake')
        .withArgs(MIN_STAKE, MIN_STAKE - 1n);
      await expect(staking.connect(agent).stake(0)).to.be.revertedWithCustomError(
        staking,
        'ZeroAmount'
      );
    });
  });

  describe('unstaking', function () {
    it('releases stake only after the cooldown', async function () {
      const { staking, token, agent } = await networkHelpers.loadFixture(staked);
      const amount = parseEther('500');

      await staking.connect(agent).requestUnstake(amount);
      const record = await staking.getAgent(agent.address);
      expect(record.stakedAmount).to.equal(parseEther('1500'));
      expect(record.pendingWithdrawal).to.equal(amount);

      await expect(staking.connect(agent).withdraw())
        .to.be.revertedWithCustomError(staking, 'CooldownActive')
        .withArgs(record.withdrawableAt);

      await networkHelpers.time.increaseTo(record.withdrawableAt);
      const before = await token.balanceOf(agent.address);
      await expect(staking.connect(agent).withdraw())
        .to.emit(staking, 'Withdrawn')
        .withArgs(agent.address, amount);
      expect(await token.balanceOf(agent.address)).to.equal(before + amount);

      await expect(staking.connect(agent).withdraw()).to.be.revertedWithCustomError(
        staking,
        'NothingToWithdraw'
      );
    });

    it('allows a full exit but not a stake below the minimum', async function () {
      const { staking, agent } = await networkHelpers.loadFixture(staked);
      await expect(staking.connect(agent).requestUnstake(parseEther('1500')))
        .to.be.revertedWithCustomError(staking, 'BelowMinimumStake')
        .withArgs(MIN_STAKE, parseEther('500'));
      await expect(staking.connect(agent).requestUnstake(parseEther('2001')))
        .to.be.revertedWithCustomError(staking, 'InsufficientStake')
        .withArgs(parseEther('2001'), parseEther('2000'));

      await staking.connect(agent).requestUnstake(parseEther('2000'));
      expect(await staking.isActive(agent.address)).to.equal(false);
    });
  });

  describe('slashing', function () {
    it('slashes active stake to the treasury', async function () {
      const { staking, token, agent, slasher, treasury } = await networkHelpers.loadFixture(staked);
      const expected = parseEther('200');

      await expect(staking.connect(slasher).slash(agent.address, 'invalid submission'))
        .to.emit(staking, 'Slashed')
        .withArgs(agent.address, expected, 'invalid submission');

      expect(await token.balanceOf(treasury.address)).to.equal(expected);
      const record = await staking.getAgent(agent.address);
      expect(record.stakedAmount).to.equal(parseEther('1800'));
      expect(record.totalSlashed).to.equal(expected);
    });

    it('reaches stake that is waiting to be withdrawn', async function () {
      const { staking, agent, slasher } = await networkHelpers.loadFixture(staked);
      await staking.connect(agent).requestUnstake(parseEther('2000'));

      await staking.connect(slasher).slash(agent.address, 'fraud');
      const record = await staking.getAgent(agent.address);
      expect(record.stakedAmount).to.equal(0n);
      expect(record.pendingWithdrawal).to.equal(parseEther('1800'));
    });

    it('takes active stake before pending stake', async function () {
      const { staking, agent, slasher } = await networkHelpers.loadFixture(staked);
      await staking.setParameters(MIN_STAKE, 9_000, COOLDOWN); // 90%
      await staking.connect(agent).requestUnstake(parseEther('1000'));

      // 90% of 2000 = 1800: all 1000 active, then 800 of the 1000 pending.
      await staking.connect(slasher).slash(agent.address, 'fraud');
      const record = await staking.getAgent(agent.address);
      expect(record.stakedAmount).to.equal(0n);
      expect(record.pendingWithdrawal).to.equal(parseEther('200'));
      expect(await staking.isActive(agent.address)).to.equal(false);
    });

    it('is restricted to slashers and registered agents', async function () {
      const { staking, agent, slasher, other } = await networkHelpers.loadFixture(staked);
      await expect(staking.connect(other).slash(agent.address, 'x')).to.be.revertedWithCustomError(
        staking,
        'AccessControlUnauthorizedAccount'
      );
      await expect(staking.connect(slasher).slash(other.address, 'x'))
        .to.be.revertedWithCustomError(staking, 'NotRegistered')
        .withArgs(other.address);
    });
  });

  describe('rewards', function () {
    it('pays rewards from the funded pool only', async function () {
      const { staking, token, agent, rewarder, other } = await networkHelpers.loadFixture(staked);
      const amount = parseEther('10');

      await expect(staking.connect(rewarder).reward(agent.address, amount))
        .to.be.revertedWithCustomError(staking, 'InsufficientRewardPool')
        .withArgs(amount, 0n);

      await expect(staking.connect(other).fundRewards(amount))
        .to.emit(staking, 'RewardPoolFunded')
        .withArgs(other.address, amount);

      const before = await token.balanceOf(agent.address);
      await expect(staking.connect(rewarder).reward(agent.address, amount))
        .to.emit(staking, 'Rewarded')
        .withArgs(agent.address, amount);

      expect(await token.balanceOf(agent.address)).to.equal(before + amount);
      expect(await staking.rewardPool()).to.equal(0n);
      const record = await staking.getAgent(agent.address);
      expect(record.totalRewards).to.equal(amount);
      expect(record.successfulApplications).to.equal(1n);
      expect(await token.balanceOf(await staking.getAddress())).to.equal(parseEther('2000'));
    });

    it('only rewards active agents, and only via the rewarder role', async function () {
      const { staking, agent, rewarder, other } = await networkHelpers.loadFixture(staked);
      await staking.fundRewards(parseEther('10'));

      await expect(staking.connect(other).reward(agent.address, 1n)).to.be.revertedWithCustomError(
        staking,
        'AccessControlUnauthorizedAccount'
      );
      await expect(staking.connect(rewarder).reward(other.address, 1n))
        .to.be.revertedWithCustomError(staking, 'AgentNotActive')
        .withArgs(other.address);
    });
  });

  describe('administration', function () {
    it('updates parameters and treasury', async function () {
      const { staking, other } = await networkHelpers.loadFixture(deploy);

      await expect(staking.setParameters(1n, 500, 60))
        .to.emit(staking, 'ParametersUpdated')
        .withArgs(1n, 500, 60);
      await expect(staking.setParameters(1n, 10_001, 60)).to.be.revertedWithCustomError(
        staking,
        'InvalidBps'
      );
      await expect(staking.setTreasury(other.address))
        .to.emit(staking, 'TreasuryUpdated')
        .withArgs(other.address);
      await expect(staking.setTreasury(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        staking,
        'ZeroAddress'
      );
      await expect(staking.connect(other).setParameters(0, 0, 0)).to.be.revertedWithCustomError(
        staking,
        'AccessControlUnauthorizedAccount'
      );
    });
  });
});
