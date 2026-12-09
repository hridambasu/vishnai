// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title AgentStaking
 * @notice Form-filling agents stake tokens to participate. Misbehaviour is
 *         slashed; successful applications are rewarded from a funded pool.
 *
 * Unstaking is two-step: {requestUnstake} starts a cooldown during which the
 * pending amount can still be slashed, then {withdraw} releases it.
 */
contract AgentStaking is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Role allowed to slash agents (e.g. a dispute resolver or authority).
    bytes32 public constant SLASHER_ROLE = keccak256("SLASHER_ROLE");

    /// @notice Role allowed to reward agents (e.g. the application registry operator).
    bytes32 public constant REWARDER_ROLE = keccak256("REWARDER_ROLE");

    uint16 private constant MAX_BPS = 10_000;

    struct Agent {
        uint256 stakedAmount;
        uint256 pendingWithdrawal;
        uint64 withdrawableAt;
        uint64 successfulApplications;
        uint256 totalRewards;
        uint256 totalSlashed;
        bool registered;
    }

    IERC20 public immutable stakingToken;

    /// @notice Minimum active stake.
    uint256 public minimumStake;
    /// @notice Share of an agent's stake (active plus pending) taken per slash, in basis points.
    uint16 public slashBps;
    /// @notice Delay between {requestUnstake} and {withdraw}, in seconds.
    uint64 public unstakeCooldown;
    /// @notice Recipient of slashed tokens.
    address public treasury;
    /// @notice Tokens available for rewards.
    uint256 public rewardPool;

    mapping(address agent => Agent) private _agents;
    address[] private _agentList;

    event Staked(address indexed agent, uint256 amount);
    event UnstakeRequested(address indexed agent, uint256 amount, uint64 withdrawableAt);
    event Withdrawn(address indexed agent, uint256 amount);
    event Slashed(address indexed agent, uint256 amount, string reason);
    event Rewarded(address indexed agent, uint256 amount);
    event RewardPoolFunded(address indexed from, uint256 amount);
    event ParametersUpdated(uint256 minimumStake, uint16 slashBps, uint64 unstakeCooldown);
    event TreasuryUpdated(address treasury);

    error ZeroAmount();
    error ZeroAddress();
    error BelowMinimumStake(uint256 minimum, uint256 resulting);
    error InsufficientStake(uint256 requested, uint256 available);
    error NotRegistered(address agent);
    error AgentNotActive(address agent);
    error NothingToWithdraw();
    error CooldownActive(uint64 withdrawableAt);
    error InsufficientRewardPool(uint256 requested, uint256 available);
    error InvalidBps(uint16 bps);

    constructor(
        address admin,
        IERC20 token,
        uint256 minimumStake_,
        uint16 slashBps_,
        uint64 unstakeCooldown_,
        address treasury_
    ) {
        if (admin == address(0) || address(token) == address(0) || treasury_ == address(0)) {
            revert ZeroAddress();
        }
        if (slashBps_ > MAX_BPS) revert InvalidBps(slashBps_);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        stakingToken = token;
        minimumStake = minimumStake_;
        slashBps = slashBps_;
        unstakeCooldown = unstakeCooldown_;
        treasury = treasury_;
        emit ParametersUpdated(minimumStake_, slashBps_, unstakeCooldown_);
        emit TreasuryUpdated(treasury_);
    }

    // ---------------------------------------------------------------------
    // Agents
    // ---------------------------------------------------------------------

    /**
     * @notice Stakes tokens, registering the caller on first use. The resulting
     *         active stake must be at least {minimumStake}.
     */
    function stake(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        Agent storage agent = _agents[msg.sender];
        uint256 resulting = agent.stakedAmount + amount;
        if (resulting < minimumStake) revert BelowMinimumStake(minimumStake, resulting);

        if (!agent.registered) {
            agent.registered = true;
            _agentList.push(msg.sender);
        }
        agent.stakedAmount = resulting;
        stakingToken.safeTransferFrom(msg.sender, address(this), amount);
        emit Staked(msg.sender, amount);
    }

    /**
     * @notice Moves `amount` of active stake into a pending withdrawal and
     *         (re)starts the cooldown. The remaining active stake must be zero
     *         or at least {minimumStake}.
     */
    function requestUnstake(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        Agent storage agent = _agents[msg.sender];
        if (amount > agent.stakedAmount) revert InsufficientStake(amount, agent.stakedAmount);
        uint256 remaining = agent.stakedAmount - amount;
        if (remaining != 0 && remaining < minimumStake) {
            revert BelowMinimumStake(minimumStake, remaining);
        }

        agent.stakedAmount = remaining;
        agent.pendingWithdrawal += amount;
        agent.withdrawableAt = uint64(block.timestamp) + unstakeCooldown;
        emit UnstakeRequested(msg.sender, amount, agent.withdrawableAt);
    }

    /// @notice Withdraws the pending amount once the cooldown has passed.
    function withdraw() external nonReentrant {
        Agent storage agent = _agents[msg.sender];
        uint256 amount = agent.pendingWithdrawal;
        if (amount == 0) revert NothingToWithdraw();
        if (block.timestamp < agent.withdrawableAt) revert CooldownActive(agent.withdrawableAt);

        agent.pendingWithdrawal = 0;
        stakingToken.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    // ---------------------------------------------------------------------
    // Slashing and rewards
    // ---------------------------------------------------------------------

    /**
     * @notice Slashes {slashBps} of the agent's active plus pending stake and
     *         sends it to the treasury. Active stake is taken first.
     * @return amount The amount slashed.
     */
    function slash(
        address agentAddress,
        string calldata reason
    ) external onlyRole(SLASHER_ROLE) nonReentrant returns (uint256 amount) {
        Agent storage agent = _agents[agentAddress];
        if (!agent.registered) revert NotRegistered(agentAddress);

        amount = ((agent.stakedAmount + agent.pendingWithdrawal) * slashBps) / MAX_BPS;
        uint256 fromActive = amount < agent.stakedAmount ? amount : agent.stakedAmount;
        agent.stakedAmount -= fromActive;
        agent.pendingWithdrawal -= amount - fromActive;
        agent.totalSlashed += amount;

        if (amount > 0) stakingToken.safeTransfer(treasury, amount);
        emit Slashed(agentAddress, amount, reason);
    }

    /// @notice Adds tokens to the reward pool.
    function fundRewards(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        rewardPool += amount;
        stakingToken.safeTransferFrom(msg.sender, address(this), amount);
        emit RewardPoolFunded(msg.sender, amount);
    }

    /// @notice Pays an active agent from the reward pool for a successful application.
    function reward(
        address agentAddress,
        uint256 amount
    ) external onlyRole(REWARDER_ROLE) nonReentrant {
        if (!isActive(agentAddress)) revert AgentNotActive(agentAddress);
        if (amount > rewardPool) revert InsufficientRewardPool(amount, rewardPool);

        Agent storage agent = _agents[agentAddress];
        rewardPool -= amount;
        agent.totalRewards += amount;
        agent.successfulApplications++;
        stakingToken.safeTransfer(agentAddress, amount);
        emit Rewarded(agentAddress, amount);
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function setParameters(
        uint256 minimumStake_,
        uint16 slashBps_,
        uint64 unstakeCooldown_
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (slashBps_ > MAX_BPS) revert InvalidBps(slashBps_);
        minimumStake = minimumStake_;
        slashBps = slashBps_;
        unstakeCooldown = unstakeCooldown_;
        emit ParametersUpdated(minimumStake_, slashBps_, unstakeCooldown_);
    }

    function setTreasury(address treasury_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasuryUpdated(treasury_);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /// @notice An agent is active while its active stake meets {minimumStake}.
    function isActive(address agentAddress) public view returns (bool) {
        Agent storage agent = _agents[agentAddress];
        return agent.registered && agent.stakedAmount > 0 && agent.stakedAmount >= minimumStake;
    }

    function getAgent(address agentAddress) external view returns (Agent memory) {
        return _agents[agentAddress];
    }

    function getAgents() external view returns (address[] memory) {
        return _agentList;
    }

    function agentCount() external view returns (uint256) {
        return _agentList.length;
    }
}
