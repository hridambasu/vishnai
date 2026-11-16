// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title VisaToken
 * @dev ERC20 utility token for the visa application system
 * 
 * Uses:
 * - Application fee discounts
 * - Agent staking
 * - Governance (future)
 */
contract VisaToken is ERC20, Ownable {
    uint256 public constant INITIAL_SUPPLY = 1_000_000_000 * 10**18; // 1 billion tokens
    uint256 public constant DISCOUNT_RATE = 10; // 10% discount per token payment

    constructor() ERC20("Visa Application Token", "VISA") Ownable(msg.sender) {
        _mint(msg.sender, INITIAL_SUPPLY);
    }

    /**
     * @dev Calculate discounted fee when paying with tokens
     * @param baseFee Base fee in wei
     * @param tokenAmount Amount of tokens to use for discount
     * @return discountedFee The discounted fee amount
     */
    function calculateDiscountedFee(
        uint256 baseFee,
        uint256 tokenAmount
    ) external pure returns (uint256) {
        // Simple linear discount: 10% per token (capped at 50% discount)
        uint256 discountPercent = (tokenAmount * DISCOUNT_RATE) / 10**18;
        if (discountPercent > 50) {
            discountPercent = 50;
        }
        return baseFee - (baseFee * discountPercent / 100);
    }

    /**
     * @dev Mint new tokens (owner only, for rewards/staking)
     * @param to Address to mint to
     * @param amount Amount to mint
     */
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}

