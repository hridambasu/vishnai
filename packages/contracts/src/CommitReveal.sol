// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title CommitReveal
 * @notice Per-user, per-field salted hash commitments.
 *
 * A user commits to a vault field by publishing `keccak256(value || salt)`,
 * where `salt` is 32 random bytes. This is the commitment produced by the
 * crypto package's `computeCommitmentHash` and stored in every encrypted
 * vault field, so a value can later be proven without trusting the vault.
 *
 * Two ways to open a commitment:
 *  - {verify}: a view call. A relying party who has been given `(value, salt)`
 *    checks it against the on-chain commitment; nothing is published.
 *  - {reveal}: the owner publishes `value` on-chain and marks the commitment
 *    as revealed. Only use this for values that may become public.
 */
contract CommitReveal {
    struct Commitment {
        bytes32 hash;
        uint64 committedAt;
        bool revealed;
    }

    mapping(address owner => mapping(bytes32 fieldId => Commitment)) private _commitments;

    event Committed(address indexed owner, bytes32 indexed fieldId, bytes32 hash);
    event CommitmentRevoked(address indexed owner, bytes32 indexed fieldId);
    event Revealed(address indexed owner, bytes32 indexed fieldId, bytes value);

    error EmptyCommitment();
    error CommitmentExists(bytes32 fieldId);
    error CommitmentNotFound(bytes32 fieldId);
    error AlreadyRevealed(bytes32 fieldId);
    error HashMismatch(bytes32 fieldId);

    /**
     * @notice Commits to a field value.
     * @param fieldId Field identifier, e.g. `keccak256("dob")`.
     * @param hash `keccak256(value || salt)`.
     */
    function commit(bytes32 fieldId, bytes32 hash) external {
        if (hash == bytes32(0)) revert EmptyCommitment();
        if (_commitments[msg.sender][fieldId].hash != bytes32(0)) {
            revert CommitmentExists(fieldId);
        }
        _commitments[msg.sender][fieldId] = Commitment({
            hash: hash,
            committedAt: uint64(block.timestamp),
            revealed: false
        });
        emit Committed(msg.sender, fieldId, hash);
    }

    /**
     * @notice Removes an unrevealed commitment so the field can be committed again,
     *         e.g. after the underlying value changed.
     */
    function revoke(bytes32 fieldId) external {
        Commitment storage commitment = _commitments[msg.sender][fieldId];
        if (commitment.hash == bytes32(0)) revert CommitmentNotFound(fieldId);
        if (commitment.revealed) revert AlreadyRevealed(fieldId);
        delete _commitments[msg.sender][fieldId];
        emit CommitmentRevoked(msg.sender, fieldId);
    }

    /**
     * @notice Publishes the committed value and marks the commitment as revealed.
     * @param value The committed bytes (UTF-8 for text values).
     * @param salt The 32-byte salt used when committing.
     */
    function reveal(bytes32 fieldId, bytes calldata value, bytes32 salt) external {
        Commitment storage commitment = _commitments[msg.sender][fieldId];
        if (commitment.hash == bytes32(0)) revert CommitmentNotFound(fieldId);
        if (commitment.revealed) revert AlreadyRevealed(fieldId);
        if (computeHash(value, salt) != commitment.hash) revert HashMismatch(fieldId);

        commitment.revealed = true;
        emit Revealed(msg.sender, fieldId, value);
    }

    /**
     * @notice Checks an opening against `owner`'s commitment without publishing it.
     * @return True if a commitment exists and `(value, salt)` opens it.
     */
    function verify(
        address owner,
        bytes32 fieldId,
        bytes calldata value,
        bytes32 salt
    ) external view returns (bool) {
        bytes32 hash = _commitments[owner][fieldId].hash;
        return hash != bytes32(0) && computeHash(value, salt) == hash;
    }

    /// @notice Returns `owner`'s commitment for `fieldId` (all zero if none).
    function getCommitment(
        address owner,
        bytes32 fieldId
    ) external view returns (Commitment memory) {
        return _commitments[owner][fieldId];
    }

    /// @notice `keccak256(value || salt)`, identical to `computeCommitmentHash` off-chain.
    function computeHash(bytes calldata value, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(value, salt));
    }
}
