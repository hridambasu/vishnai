import { computeCommitmentHash, createCommitment, generateSalt } from '@vault/crypto';
import { expect } from 'chai';
import { id, toUtf8Bytes } from 'ethers';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();

const DOB = id('dob');

describe('CommitReveal', function () {
  async function deploy() {
    const [alice, bob] = await ethers.getSigners();
    const commitReveal = await ethers.deployContract('CommitReveal');
    return { commitReveal, alice: alice!, bob: bob! };
  }

  it('computes the same hash as @vault/crypto', async function () {
    const { commitReveal } = await networkHelpers.loadFixture(deploy);
    const salt = generateSalt();
    for (const value of ['1990-01-01', 'A12345678', 'Zoë 李', '']) {
      expect(await commitReveal.computeHash(toUtf8Bytes(value), salt)).to.equal(
        computeCommitmentHash(value, salt)
      );
    }
  });

  it('stores a commitment and verifies an off-chain opening without revealing', async function () {
    const { commitReveal, alice, bob } = await networkHelpers.loadFixture(deploy);
    const { hash, salt } = createCommitment('1990-01-01');

    await expect(commitReveal.connect(alice).commit(DOB, hash))
      .to.emit(commitReveal, 'Committed')
      .withArgs(alice.address, DOB, hash);

    expect(await commitReveal.verify(alice.address, DOB, toUtf8Bytes('1990-01-01'), salt)).to.equal(
      true
    );
    expect(await commitReveal.verify(alice.address, DOB, toUtf8Bytes('1990-01-02'), salt)).to.equal(
      false
    );
    expect(await commitReveal.verify(bob.address, DOB, toUtf8Bytes('1990-01-01'), salt)).to.equal(
      false
    );

    const stored = await commitReveal.getCommitment(alice.address, DOB);
    expect(stored.hash).to.equal(hash);
    expect(stored.revealed).to.equal(false);
  });

  it('rejects empty and duplicate commitments', async function () {
    const { commitReveal } = await networkHelpers.loadFixture(deploy);
    const { hash } = createCommitment('x');

    await expect(commitReveal.commit(DOB, ethers.ZeroHash)).to.be.revertedWithCustomError(
      commitReveal,
      'EmptyCommitment'
    );
    await commitReveal.commit(DOB, hash);
    await expect(commitReveal.commit(DOB, hash))
      .to.be.revertedWithCustomError(commitReveal, 'CommitmentExists')
      .withArgs(DOB);
  });

  it('reveals a value once', async function () {
    const { commitReveal, alice } = await networkHelpers.loadFixture(deploy);
    const { hash, salt } = createCommitment('A12345678');
    await commitReveal.commit(DOB, hash);

    await expect(commitReveal.reveal(DOB, toUtf8Bytes('A12345679'), salt))
      .to.be.revertedWithCustomError(commitReveal, 'HashMismatch')
      .withArgs(DOB);

    await expect(commitReveal.reveal(DOB, toUtf8Bytes('A12345678'), salt))
      .to.emit(commitReveal, 'Revealed')
      .withArgs(alice.address, DOB, ethers.hexlify(toUtf8Bytes('A12345678')));
    expect((await commitReveal.getCommitment(alice.address, DOB)).revealed).to.equal(true);

    await expect(
      commitReveal.reveal(DOB, toUtf8Bytes('A12345678'), salt)
    ).to.be.revertedWithCustomError(commitReveal, 'AlreadyRevealed');
    await expect(commitReveal.revoke(DOB)).to.be.revertedWithCustomError(
      commitReveal,
      'AlreadyRevealed'
    );
  });

  it('cannot reveal a missing commitment', async function () {
    const { commitReveal } = await networkHelpers.loadFixture(deploy);
    await expect(commitReveal.reveal(DOB, toUtf8Bytes('x'), generateSalt()))
      .to.be.revertedWithCustomError(commitReveal, 'CommitmentNotFound')
      .withArgs(DOB);
  });

  it('revokes an unrevealed commitment so it can be replaced', async function () {
    const { commitReveal, alice } = await networkHelpers.loadFixture(deploy);
    await commitReveal.commit(DOB, createCommitment('old').hash);

    await expect(commitReveal.revoke(DOB))
      .to.emit(commitReveal, 'CommitmentRevoked')
      .withArgs(alice.address, DOB);

    const replacement = createCommitment('new');
    await commitReveal.commit(DOB, replacement.hash);
    expect((await commitReveal.getCommitment(alice.address, DOB)).hash).to.equal(replacement.hash);
    await expect(commitReveal.revoke(id('missing'))).to.be.revertedWithCustomError(
      commitReveal,
      'CommitmentNotFound'
    );
  });
});
