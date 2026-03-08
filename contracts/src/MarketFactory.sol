// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {PrivateMarket} from "./PrivateMarket.sol";

contract MarketFactory is Ownable {
    event MarketCreated(address indexed market, address indexed creator, string question, uint256 closeTime, uint256 duration);
    event CREConsumerUpdated(address indexed newConsumer);

    uint256 public constant MIN_DURATION = 5 minutes;
    uint256 public constant MAX_DURATION = 30 days;

    address public creConsumer;
    address public paymentToken;
    address[] public markets;
    mapping(address => bool) public isFactoryMarket;

    constructor(address consumer, address token) Ownable(msg.sender) {
        require(consumer != address(0), "invalid consumer");
        require(token != address(0), "invalid token");
        creConsumer = consumer;
        paymentToken = token;
    }

    /// @notice Create a new prediction market with a duration in seconds.
    function createMarket(string calldata question, uint256 duration) external returns (address marketAddress) {
        require(bytes(question).length > 0, "question required");
        require(duration >= MIN_DURATION && duration <= MAX_DURATION, "invalid duration");

        uint256 closeTime = block.timestamp + duration;
        uint256 id = markets.length;

        PrivateMarket market = new PrivateMarket(question, closeTime, msg.sender, creConsumer, id, paymentToken);
        marketAddress = address(market);

        markets.push(marketAddress);
        isFactoryMarket[marketAddress] = true;

        emit MarketCreated(marketAddress, msg.sender, question, closeTime, duration);
    }

    function setCREConsumer(address consumer) external onlyOwner {
        require(consumer != address(0), "invalid consumer");
        creConsumer = consumer;
        emit CREConsumerUpdated(consumer);
    }

    function totalMarkets() external view returns (uint256) {
        return markets.length;
    }

    function getMarkets(uint256 offset, uint256 limit) external view returns (address[] memory page) {
        uint256 length = markets.length;
        if (offset >= length) {
            return new address[](0);
        }

        uint256 end = offset + limit;
        if (end > length) {
            end = length;
        }

        page = new address[](end - offset);
        uint256 index;
        for (uint256 i = offset; i < end; i++) {
            page[index] = markets[i];
            index++;
        }
    }
}
