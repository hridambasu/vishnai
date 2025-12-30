// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title CommitReveal
 * @dev Implements a commit-reveal scheme for privacy-preserving on-chain verification
 * 
 * Users commit to values by submitting keccak256(value + salt).
 * Later, they reveal the value and salt, which can be verified on-chain.
 */
contract CommitReveal {
    struct Commitment {
        bytes32 hash;
        uint256 timestamp;
        bool revealed;
    }

    // Mapping: user address => field ID => Commitment
    mapping(address => mapping(bytes32 => Commitment)) public commitments;

    event Committed(address indexed user, bytes32 indexed fieldId, bytes32 hash, uint256 timestamp);
    event Revealed(address indexed user, bytes32 indexed fieldId, bytes32 value, bytes32 salt);

    /**
     * @dev Commit to a value by submitting its hash
     * @param fieldId Unique identifier for the field
     * @param hash keccak256(value + salt)
     */
    function commit(bytes32 fieldId, bytes32 hash) external payable {
        require(commitments[msg.sender][fieldId].hash == bytes32(0), "Commitment already exists");
        require(!commitments[msg.sender][fieldId].revealed, "Already revealed");

        commitments[msg.sender][fieldId] = Commitment({
            hash: hash,
            timestamp: block.timestamp,
            revealed: false
        });

        emit Committed(msg.sender, fieldId, hash, block.timestamp);
    }

    /**
     * @dev Reveal a committed value
     * @param fieldId The field ID that was committed
     * @param value The revealed value (as bytes32)
     * @param salt The revealed salt (as bytes32)
     */
    function reveal(bytes32 fieldId, bytes32 value, bytes32 salt) external {
        Commitment storage commitment = commitments[msg.sender][fieldId];
        require(commitment.hash != bytes32(0), "No commitment found");
        require(!commitment.revealed, "Already revealed");

        bytes32 computedHash = keccak256(abi.encodePacked(value, salt));
        require(computedHash == commitment.hash, "Hash mismatch");

        commitment.revealed = true;

        emit Revealed(msg.sender, fieldId, value, salt);
    }

    /**
     * @dev Verify if a commitment exists and is valid
     * @param user The user address
     * @param fieldId The field ID
     * @return exists True if commitment exists
     * @return revealed True if commitment has been revealed
     * @return hash The commitment hash
     */
    function verifyCommitment(
        address user,
        bytes32 fieldId
    ) external view returns (bool exists, bool revealed, bytes32 hash) {
        Commitment memory commitment = commitments[user][fieldId];
        exists = commitment.hash != bytes32(0);
        revealed = commitment.revealed;
        hash = commitment.hash;
    }

    /**
     * @dev Get commitment details
     * @param user The user address
     * @param fieldId The field ID
     * @return The commitment struct
     */
    function getCommitment(
        address user,
        bytes32 fieldId
    ) external view returns (Commitment memory) {
        return commitments[user][fieldId];
    }
}

