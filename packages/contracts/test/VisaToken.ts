import { expect } from 'chai';
import { parseEther } from 'ethers';
import { network } from 'hardhat';

import OnchainVisaModule from '../ignition/modules/OnchainVisa.js';

const { ethers, ignition, networkHelpers } = await network.create();

describe('VisaToken', function () {
  async function deploy() {
    const [owner, other] = await ethers.getSigners();
    const token = await ethers.deployContract('VisaToken', [owner!.address]);
    return { token, owner: owner!, other: other! };
  }

  it('mints the initial supply to the owner', async function () {
    const { token, owner } = await networkHelpers.loadFixture(deploy);
    expect(await token.name()).to.equal('Visa Application Token');
    expect(await token.symbol()).to.equal('VISA');
    expect(await token.totalSupply()).to.equal(parseEther('1000000000'));
    expect(await token.balanceOf(owner.address)).to.equal(parseEther('1000000000'));
    expect(await token.owner()).to.equal(owner.address);
  });

  it('applies a 10% discount per token, capped at 50%', async function () {
    const { token } = await networkHelpers.loadFixture(deploy);
    const fee = parseEther('1');
    const cases: Array<[string, string]> = [
      ['0', '1'],
      ['1', '0.9'],
      ['1.5', '0.85'],
      ['4.99', '0.51'],
      ['5', '0.5'],
      ['1000', '0.5']
    ];
    for (const [tokens, expected] of cases) {
      expect(await token.calculateDiscountedFee(fee, parseEther(tokens))).to.equal(
        parseEther(expected)
      );
    }
    expect(await token.calculateDiscountedFee(fee, ethers.MaxUint256)).to.equal(parseEther('0.5'));
  });

  it('lets only the owner mint', async function () {
    const { token, other } = await networkHelpers.loadFixture(deploy);
    await token.mint(other.address, 5n);
    expect(await token.balanceOf(other.address)).to.equal(5n);
    await expect(token.connect(other).mint(other.address, 5n))
      .to.be.revertedWithCustomError(token, 'OwnableUnauthorizedAccount')
      .withArgs(other.address);
  });
});

describe('OnchainVisa Ignition module', function () {
  it('deploys and wires the full suite', async function () {
    const [admin] = await ethers.getSigners();
    const deployed = await ignition.deploy(OnchainVisaModule);
    const registry = await ethers.getContractAt(
      'ApplicationRegistry',
      await deployed.applicationRegistry.getAddress()
    );
    const staking = await ethers.getContractAt(
      'AgentStaking',
      await deployed.agentStaking.getAddress()
    );

    expect(await registry.applicationFee()).to.equal(parseEther('0.01'));
    expect(await registry.hasRole(await registry.DEFAULT_ADMIN_ROLE(), admin!.address)).to.equal(
      true
    );
    expect(await staking.stakingToken()).to.equal(await deployed.visaToken.getAddress());
    expect(await staking.treasury()).to.equal(admin!.address);
    expect(await staking.minimumStake()).to.equal(parseEther('1000'));
    expect(ethers.isAddress(await deployed.commitReveal.getAddress())).to.equal(true);
  });
});
