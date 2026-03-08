// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Mintable USDC-like ERC20 for testing (6 decimals).
contract MockUSDC is ERC20 {
    constructor(uint256 initialSupply) ERC20("USD Coin", "USDC") {
        _mint(msg.sender, initialSupply);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @dev Anyone can mint on testnet for easy testing.
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
