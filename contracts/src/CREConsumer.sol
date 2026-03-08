// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReceiverTemplate} from "./interfaces/ReceiverTemplate.sol";

interface IPrivateMarket {
    function resolveFromOracle(bool isYesOutcome, bytes32 sourceHash, string calldata evidenceUri) external;
}

/// @title CREConsumer
/// @notice Receives CRE workflow reports and forwards resolution to PrivateMarket contracts.
/// @dev Inherits ReceiverTemplate which validates the forwarder, workflow ID, and author.
contract CREConsumer is ReceiverTemplate {
    event MarketResolutionSubmitted(
        address indexed market,
        bool isYesOutcome,
        uint16 confidence,
        string responseId
    );

    constructor(address _forwarder) ReceiverTemplate(_forwarder) {}

    /// @notice Decodes the CRE report and forwards resolution to the target market.
    /// @param report ABI-encoded (address market, bool isYesOutcome, uint16 confidence, string responseId)
    function _processReport(bytes calldata report) internal override {
        (address market, bool isYesOutcome, uint16 confidence, string memory responseId) =
            abi.decode(report, (address, bool, uint16, string));

        IPrivateMarket(market).resolveFromOracle(
            isYesOutcome,
            keccak256(abi.encodePacked(responseId)),
            responseId
        );

        emit MarketResolutionSubmitted(market, isYesOutcome, confidence, responseId);
    }
}
