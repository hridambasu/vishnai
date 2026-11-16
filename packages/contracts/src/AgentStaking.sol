// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "./VisaToken.sol";

/**
 * @title AgentStaking
 * @dev Manages agent staking, slashing, and rewards
 * 
 * Agents stake tokens to participate in the system.
 * Bad behavior results in slashing.
 * Successful applications result in rewards.
 */
contract AgentStaking {
    VisaToken public visaToken;
    uint256 public minimumStake;
    uint256 public slashPercentage; // Percentage to slash (e.g., 10 = 10%)

    struct Agent {
        uint256 stakedAmount;
        uint256 totalRewards;
        uint256 totalSlashed;
        uint256 successfulApplications;
        bool isActive;
    }

    mapping(address => Agent) public agents;
    address[] public agentList;

    event AgentRegistered(address indexed agent, uint256 stakeAmount);
    event AgentSlashed(address indexed agent, uint256 amount, string reason);
    event AgentRewarded(address indexed agent, uint256 amount);
    event AgentUnstaked(address indexed agent, uint256 amount);

    constructor(address _visaToken, uint256 _minimumStake, uint256 _slashPercentage) {
        visaToken = VisaToken(_visaToken);
        minimumStake = _minimumStake;
        slashPercentage = _slashPercentage;
    }

    /**
     * @dev Register as an agent by staking tokens
     * @param stakeAmount Amount of tokens to stake
     */
    function registerAgent(uint256 stakeAmount) external {
        require(stakeAmount >= minimumStake, "Insufficient stake");
        require(!agents[msg.sender].isActive, "Already registered");

        require(
            visaToken.transferFrom(msg.sender, address(this), stakeAmount),
            "Transfer failed"
        );

        agents[msg.sender] = Agent({
            stakedAmount: stakeAmount,
            totalRewards: 0,
            totalSlashed: 0,
            successfulApplications: 0,
            isActive: true
        });

        agentList.push(msg.sender);
        emit AgentRegistered(msg.sender, stakeAmount);
    }

    /**
     * @dev Slash an agent for bad behavior
     * @param agent Address of the agent
     * @param reason Reason for slashing
     */
    function slashAgent(address agent, string memory reason) external {
        // TODO: Add access control for authorities
        Agent storage agentData = agents[agent];
        require(agentData.isActive, "Agent not active");

        uint256 slashAmount = (agentData.stakedAmount * slashPercentage) / 100;
        agentData.stakedAmount -= slashAmount;
        agentData.totalSlashed += slashAmount;

        // Transfer slashed tokens to treasury (or burn)
        require(visaToken.transfer(address(this), slashAmount), "Slash transfer failed");

        emit AgentSlashed(agent, slashAmount, reason);
    }

    /**
     * @dev Reward an agent for successful application
     * @param agent Address of the agent
     * @param rewardAmount Amount to reward
     */
    function rewardAgent(address agent, uint256 rewardAmount) external {
        // TODO: Add access control for ApplicationRegistry
        Agent storage agentData = agents[agent];
        require(agentData.isActive, "Agent not active");

        agentData.totalRewards += rewardAmount;
        agentData.successfulApplications++;

        require(
            visaToken.transfer(agent, rewardAmount),
            "Reward transfer failed"
        );

        emit AgentRewarded(agent, rewardAmount);
    }

    /**
     * @dev Unstake tokens (with cooldown period - TODO)
     * @param amount Amount to unstake
     */
    function unstake(uint256 amount) external {
        Agent storage agentData = agents[msg.sender];
        require(agentData.isActive, "Not an active agent");
        require(amount <= agentData.stakedAmount, "Insufficient stake");

        agentData.stakedAmount -= amount;

        require(visaToken.transfer(msg.sender, amount), "Unstake transfer failed");

        if (agentData.stakedAmount == 0) {
            agentData.isActive = false;
        }

        emit AgentUnstaked(msg.sender, amount);
    }

    /**
     * @dev Get agent information
     * @param agent Address of the agent
     * @return The agent struct
     */
    function getAgent(address agent) external view returns (Agent memory) {
        return agents[agent];
    }

    /**
     * @dev Get all registered agents
     * @return Array of agent addresses
     */
    function getAllAgents() external view returns (address[] memory) {
        return agentList;
    }
}

