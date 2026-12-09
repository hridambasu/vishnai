import { createCommitment, generateSalt } from '@vault/crypto';
import { expect } from 'chai';
import { parseEther, toUtf8Bytes } from 'ethers';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();

const FEE = parseEther('0.01');
const APP_ID = '0x000000000000000000000000000000003f1c2b8e4d5a4c6b9e7f8a9b0c1d2e3f';

enum Status {
  Pending,
  Submitted,
  UnderReview,
  Approved,
  Rejected,
  Cancelled
}

/** Five page payloads and their commitments, as the agent package produces them. */
function pages() {
  return [1, 2, 3, 4, 5].map((page) => {
    const data = JSON.stringify({ page, value: `page-${page}` });
    return { page, data, ...createCommitment(data) };
  });
}

describe('ApplicationRegistry', function () {
  async function deploy() {
    const [admin, applicant, authority, other] = await ethers.getSigners();
    const registry = await ethers.deployContract('ApplicationRegistry', [admin!.address, FEE]);
    await registry.grantRole(await registry.AUTHORITY_ROLE(), authority!.address);
    return { registry, admin: admin!, applicant: applicant!, authority: authority!, other: other! };
  }

  async function submitted() {
    const fixture = await deploy();
    const { registry, applicant } = fixture;
    const committed = pages();
    await registry.connect(applicant).createApplication(APP_ID, { value: FEE });
    await registry
      .connect(applicant)
      .submitPageCommitments(
        APP_ID,
        committed.map((p) => p.hash) as [string, string, string, string, string]
      );
    await registry.connect(applicant).finalizeApplication(APP_ID);
    return { ...fixture, committed };
  }

  describe('creation', function () {
    it('requires the exact fee', async function () {
      const { registry, applicant } = await networkHelpers.loadFixture(deploy);
      await expect(registry.connect(applicant).createApplication(APP_ID, { value: FEE - 1n }))
        .to.be.revertedWithCustomError(registry, 'IncorrectFee')
        .withArgs(FEE, FEE - 1n);
      await expect(
        registry.connect(applicant).createApplication(APP_ID, { value: FEE + 1n })
      ).to.be.revertedWithCustomError(registry, 'IncorrectFee');
    });

    it('creates an application', async function () {
      const { registry, applicant } = await networkHelpers.loadFixture(deploy);
      await expect(registry.connect(applicant).createApplication(APP_ID, { value: FEE }))
        .to.emit(registry, 'ApplicationCreated')
        .withArgs(APP_ID, applicant.address, FEE);

      const app = await registry.getApplication(APP_ID);
      expect(app.applicant).to.equal(applicant.address);
      expect(app.status).to.equal(Status.Pending);
      expect(app.feePaid).to.equal(FEE);
      expect(await registry.applicationCount()).to.equal(1n);
      expect(await registry.getApplicantApplications(applicant.address)).to.deep.equal([APP_ID]);
    });

    it('rejects duplicate IDs', async function () {
      const { registry, applicant, other } = await networkHelpers.loadFixture(deploy);
      await registry.connect(applicant).createApplication(APP_ID, { value: FEE });
      await expect(registry.connect(other).createApplication(APP_ID, { value: FEE }))
        .to.be.revertedWithCustomError(registry, 'ApplicationExists')
        .withArgs(APP_ID);
    });

    it('reports unknown applications', async function () {
      const { registry } = await networkHelpers.loadFixture(deploy);
      await expect(registry.getApplication(APP_ID))
        .to.be.revertedWithCustomError(registry, 'ApplicationNotFound')
        .withArgs(APP_ID);
    });
  });

  describe('page commitments', function () {
    it('accepts single pages, allows replacement and requires all pages to finalize', async function () {
      const { registry, applicant } = await networkHelpers.loadFixture(deploy);
      const committed = pages();
      await registry.connect(applicant).createApplication(APP_ID, { value: FEE });

      for (const p of committed.slice(0, 4)) {
        await expect(registry.connect(applicant).submitPageCommitment(APP_ID, p.page, p.hash))
          .to.emit(registry, 'PageCommitted')
          .withArgs(APP_ID, p.page, p.hash);
      }
      await expect(registry.connect(applicant).finalizeApplication(APP_ID))
        .to.be.revertedWithCustomError(registry, 'MissingPageCommitment')
        .withArgs(APP_ID, 5);

      const replacement = createCommitment('replacement');
      await registry.connect(applicant).submitPageCommitment(APP_ID, 1, replacement.hash);
      await registry.connect(applicant).submitPageCommitment(APP_ID, 5, committed[4]!.hash);

      await expect(registry.connect(applicant).finalizeApplication(APP_ID))
        .to.emit(registry, 'StatusChanged')
        .withArgs(APP_ID, Status.Submitted);
      const app = await registry.getApplication(APP_ID);
      expect(app.pageCommitments[0]).to.equal(replacement.hash);
      expect(app.submittedAt).to.be.greaterThan(0n);
    });

    it('validates page numbers and commitments', async function () {
      const { registry, applicant } = await networkHelpers.loadFixture(deploy);
      await registry.connect(applicant).createApplication(APP_ID, { value: FEE });
      const { hash } = createCommitment('x');

      for (const page of [0, 6]) {
        await expect(registry.connect(applicant).submitPageCommitment(APP_ID, page, hash))
          .to.be.revertedWithCustomError(registry, 'InvalidPage')
          .withArgs(page);
      }
      await expect(
        registry.connect(applicant).submitPageCommitment(APP_ID, 1, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, 'EmptyCommitment');
    });

    it('only lets the applicant edit a pending application', async function () {
      const { registry, applicant, other } = await networkHelpers.loadFixture(submitted);
      const { hash } = createCommitment('x');

      await expect(registry.connect(other).submitPageCommitment(APP_ID, 1, hash))
        .to.be.revertedWithCustomError(registry, 'NotApplicant')
        .withArgs(APP_ID);
      await expect(registry.connect(applicant).submitPageCommitment(APP_ID, 1, hash))
        .to.be.revertedWithCustomError(registry, 'InvalidStatus')
        .withArgs(APP_ID, Status.Submitted);
    });

    it('verifies page reveals made with @vault/crypto commitments', async function () {
      const { registry, committed } = await networkHelpers.loadFixture(submitted);

      for (const p of committed) {
        expect(
          await registry.verifyPageReveal(APP_ID, p.page, toUtf8Bytes(p.data), p.salt)
        ).to.equal(true);
      }
      const page2 = committed[1]!;
      expect(
        await registry.verifyPageReveal(APP_ID, 2, toUtf8Bytes(`${page2.data} `), page2.salt)
      ).to.equal(false);
      expect(
        await registry.verifyPageReveal(APP_ID, 2, toUtf8Bytes(page2.data), generateSalt())
      ).to.equal(false);
      expect(
        await registry.verifyPageReveal(APP_ID, 3, toUtf8Bytes(page2.data), page2.salt)
      ).to.equal(false);
      await expect(
        registry.verifyPageReveal(APP_ID, 0, toUtf8Bytes(page2.data), page2.salt)
      ).to.be.revertedWithCustomError(registry, 'InvalidPage');
    });
  });

  describe('review', function () {
    it('lets an authority review and approve', async function () {
      const { registry, authority } = await networkHelpers.loadFixture(submitted);

      await expect(registry.connect(authority).startReview(APP_ID))
        .to.emit(registry, 'StatusChanged')
        .withArgs(APP_ID, Status.UnderReview);
      await expect(registry.connect(authority).decide(APP_ID, true))
        .to.emit(registry, 'StatusChanged')
        .withArgs(APP_ID, Status.Approved);

      const app = await registry.getApplication(APP_ID);
      expect(app.status).to.equal(Status.Approved);
      expect(app.decidedAt).to.be.greaterThan(0n);
    });

    it('lets an authority reject', async function () {
      const { registry, authority } = await networkHelpers.loadFixture(submitted);
      await registry.connect(authority).startReview(APP_ID);
      await registry.connect(authority).decide(APP_ID, false);
      expect((await registry.getApplication(APP_ID)).status).to.equal(Status.Rejected);
    });

    it('restricts review to authorities', async function () {
      const { registry, applicant } = await networkHelpers.loadFixture(submitted);
      await expect(registry.connect(applicant).startReview(APP_ID))
        .to.be.revertedWithCustomError(registry, 'AccessControlUnauthorizedAccount')
        .withArgs(applicant.address, await registry.AUTHORITY_ROLE());
      await expect(registry.connect(applicant).decide(APP_ID, true)).to.be.revertedWithCustomError(
        registry,
        'AccessControlUnauthorizedAccount'
      );
    });

    it('enforces the lifecycle order', async function () {
      const { registry, authority } = await networkHelpers.loadFixture(submitted);
      await expect(registry.connect(authority).decide(APP_ID, true))
        .to.be.revertedWithCustomError(registry, 'InvalidStatus')
        .withArgs(APP_ID, Status.Submitted);
      await registry.connect(authority).startReview(APP_ID);
      await expect(registry.connect(authority).startReview(APP_ID))
        .to.be.revertedWithCustomError(registry, 'InvalidStatus')
        .withArgs(APP_ID, Status.UnderReview);
    });
  });

  describe('cancellation', function () {
    it('lets the applicant cancel before review', async function () {
      const { registry, applicant, other, authority } = await networkHelpers.loadFixture(submitted);

      await expect(registry.connect(other).cancelApplication(APP_ID))
        .to.be.revertedWithCustomError(registry, 'NotApplicant')
        .withArgs(APP_ID);
      await expect(registry.connect(applicant).cancelApplication(APP_ID))
        .to.emit(registry, 'StatusChanged')
        .withArgs(APP_ID, Status.Cancelled);
      await expect(registry.connect(authority).startReview(APP_ID)).to.be.revertedWithCustomError(
        registry,
        'InvalidStatus'
      );
    });

    it('cannot cancel once under review', async function () {
      const { registry, applicant, authority } = await networkHelpers.loadFixture(submitted);
      await registry.connect(authority).startReview(APP_ID);
      await expect(registry.connect(applicant).cancelApplication(APP_ID))
        .to.be.revertedWithCustomError(registry, 'InvalidStatus')
        .withArgs(APP_ID, Status.UnderReview);
    });
  });

  describe('administration', function () {
    it('withdraws collected fees to the chosen address', async function () {
      const { registry, other } = await networkHelpers.loadFixture(submitted);
      const before = await ethers.provider.getBalance(other.address);

      await expect(registry.withdrawFees(other.address, FEE))
        .to.emit(registry, 'FeesWithdrawn')
        .withArgs(other.address, FEE);
      expect(await ethers.provider.getBalance(other.address)).to.equal(before + FEE);
      expect(await ethers.provider.getBalance(await registry.getAddress())).to.equal(0n);

      await expect(registry.withdrawFees(other.address, 1n))
        .to.be.revertedWithCustomError(registry, 'InsufficientBalance')
        .withArgs(1n, 0n);
    });

    it('restricts fee management to the admin', async function () {
      const { registry, other } = await networkHelpers.loadFixture(submitted);
      await expect(
        registry.connect(other).withdrawFees(other.address, FEE)
      ).to.be.revertedWithCustomError(registry, 'AccessControlUnauthorizedAccount');
      await expect(registry.connect(other).setApplicationFee(0n)).to.be.revertedWithCustomError(
        registry,
        'AccessControlUnauthorizedAccount'
      );
    });

    it('updates the fee', async function () {
      const { registry } = await networkHelpers.loadFixture(deploy);
      await expect(registry.setApplicationFee(FEE * 2n))
        .to.emit(registry, 'ApplicationFeeUpdated')
        .withArgs(FEE * 2n);
      expect(await registry.applicationFee()).to.equal(FEE * 2n);
    });
  });
});
