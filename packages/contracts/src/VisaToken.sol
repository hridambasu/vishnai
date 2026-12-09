// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title VisaToken
 * @notice ERC-20 utility token for the application network: agent staking,
 *         agent rewards and application fee discounts.
 */
contract VisaToken is ERC20, ERC20Permit, Ownable {
    /// @notice Supply minted to the initial owner: one billion tokens.
    uint256 public constant INITIAL_SUPPLY = 1_000_000_000 ether;

    /// @notice Fee discount, in percent, per whole token applied.
    uint256 public constant DISCOUNT_PERCENT_PER_TOKEN = 10;

    /// @notice Maximum fee discount, in percent.
    uint256 public constant MAX_DISCOUNT_PERCENT = 50;

    constructor(
        address initialOwner
    )
        ERC20("Visa Application Token", "VISA")
        ERC20Permit("Visa Application Token")
        Ownable(initialOwner)
    {
        _mint(initialOwner, INITIAL_SUPPLY);
    }

    /**
     * @notice Fee after applying a token discount: 10% per token (fractions pro
     *         rata, rounded down to a whole percent), capped at 50%.
     * @param baseFee Fee before discount, in wei.
     * @param tokenAmount Tokens applied, in base units (18 decimals).
     */
    function calculateDiscountedFee(
        uint256 baseFee,
        uint256 tokenAmount
    ) external pure returns (uint256) {
        uint256 cap = (MAX_DISCOUNT_PERCENT * 1 ether) / DISCOUNT_PERCENT_PER_TOKEN;
        uint256 discountPercent =
            tokenAmount >= cap
                ? MAX_DISCOUNT_PERCENT
                : (tokenAmount * DISCOUNT_PERCENT_PER_TOKEN) / 1 ether;
        return baseFee - (baseFee * discountPercent) / 100;
    }

    /// @notice Mints new tokens, e.g. to fund the agent reward pool.
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
