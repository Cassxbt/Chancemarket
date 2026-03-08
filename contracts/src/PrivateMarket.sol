// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract PrivateMarket is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum MarketStatus { Open, Resolved, Cancelled }
    enum Outcome { Unset, Yes, No }

    struct Bet {
        bytes32 commitment;
        uint256 amount;       // Original deposit (before fee)
        uint256 netAmount;    // Deposit after fee (goes into pool)
        uint256 shares;       // Time-weighted shares
        bool predictedYes;
        bool revealed;
        bool claimed;
    }

    event BetCommitted(address indexed bettor, uint256 amount, uint256 shares, bytes32 commitment);
    event BetRevealed(address indexed bettor, bool predictedYes, uint256 netAmount, uint256 shares);
    event SettlementRequested(uint256 indexed marketId, string question);
    event MarketResolved(Outcome indexed outcome, bytes32 sourceHash, string evidenceUri);
    event MarketCancelled(string reason);
    event PayoutClaimed(address indexed bettor, uint256 amount);
    event RefundClaimed(address indexed bettor, uint256 amount);

    uint256 public constant MIN_BET = 1e6;          // 1 USDC (6 decimals)
    uint256 public constant REVEAL_WINDOW = 24 hours;
    uint256 public constant FEE_BPS = 100;           // 1% fee (100 basis points)
    uint256 public constant FAIR_LAUNCH_PCT = 10;    // First 10% of duration = 1.0x multiplier
    uint256 public constant MULTIPLIER_BASE = 10000; // 100% = 10000
    uint256 public constant MIN_MULTIPLIER = 2000;   // 0.2x floor

    IERC20 public immutable paymentToken;
    uint256 public marketId;
    string public marketQuestion;
    uint256 public marketStartTime;
    uint256 public marketCloseTime;
    address public immutable creator;
    address public immutable creConsumer;

    MarketStatus public status;
    Outcome public outcome;

    bytes32 public resolutionSourceHash;
    string public resolutionEvidenceUri;

    uint256 public totalCommitted;
    uint256 public accumulatedFees;

    // Pool tracking (populated during reveal)
    uint256 public yesPool;
    uint256 public noPool;
    uint256 public totalYesShares;
    uint256 public totalNoShares;

    bool public settlementRequested;
    address public settlementRequester;
    uint256 public settlementRequestedAt;

    mapping(address => Bet) public bets;

    modifier onlyOpenMarket() {
        require(status == MarketStatus.Open, "market not open");
        _;
    }

    constructor(
        string memory question,
        uint256 closeTime,
        address marketCreator,
        address consumer,
        uint256 id,
        address token
    ) Ownable(marketCreator) {
        require(bytes(question).length > 0, "question required");
        require(closeTime > block.timestamp + 5 minutes, "close time too soon");
        require(consumer != address(0), "invalid consumer");
        require(token != address(0), "invalid token");

        paymentToken = IERC20(token);
        marketId = id;
        marketQuestion = question;
        marketStartTime = block.timestamp;
        marketCloseTime = closeTime;
        creator = marketCreator;
        creConsumer = consumer;
        status = MarketStatus.Open;
        outcome = Outcome.Unset;
    }

    /// @notice Calculate time-weighted shares for a given net amount.
    /// Early bettors get more shares: 1.0x during fair launch (first 10% of duration),
    /// then linear decay from 1.0x to 0.2x over the remaining 90%.
    function calculateShares(uint256 netAmount) public view returns (uint256) {
        uint256 duration = marketCloseTime - marketStartTime;
        uint256 fairLaunchEnd = marketStartTime + (duration * FAIR_LAUNCH_PCT / 100);

        uint256 multiplier;
        if (block.timestamp <= fairLaunchEnd) {
            multiplier = MULTIPLIER_BASE; // 1.0x
        } else {
            uint256 decayDuration = marketCloseTime - fairLaunchEnd;
            uint256 decayElapsed = block.timestamp - fairLaunchEnd;
            if (decayElapsed >= decayDuration) {
                multiplier = MIN_MULTIPLIER; // 0.2x floor
            } else {
                // Linear decay: 10000 → 2000
                multiplier = MULTIPLIER_BASE - ((MULTIPLIER_BASE - MIN_MULTIPLIER) * decayElapsed / decayDuration);
            }
        }

        return (netAmount * multiplier) / MULTIPLIER_BASE;
    }

    /// @notice Place a bet with a commitment hash. 1% fee deducted. Shares are time-weighted.
    function placeBet(bytes32 commitment, uint256 amount) external onlyOpenMarket nonReentrant {
        require(block.timestamp < marketCloseTime, "market closed");
        require(amount >= MIN_BET, "below minimum bet");

        Bet storage bet = bets[msg.sender];
        require(bet.amount == 0, "bet already placed");

        // Deduct 1% fee
        uint256 fee = (amount * FEE_BPS) / MULTIPLIER_BASE;
        uint256 netAmount = amount - fee;
        accumulatedFees += fee;

        // Calculate time-weighted shares
        uint256 userShares = calculateShares(netAmount);

        paymentToken.safeTransferFrom(msg.sender, address(this), amount);

        bets[msg.sender] = Bet({
            commitment: commitment,
            amount: amount,
            netAmount: netAmount,
            shares: userShares,
            predictedYes: false,
            revealed: false,
            claimed: false
        });

        totalCommitted += netAmount;

        emit BetCommitted(msg.sender, amount, userShares, commitment);
    }

    /// @notice Reveal your bet direction after market close. Must match commitment.
    function revealBet(bool predictedYes, bytes32 salt) external onlyOpenMarket {
        require(block.timestamp >= marketCloseTime, "reveal starts after close");
        require(block.timestamp <= marketCloseTime + REVEAL_WINDOW, "reveal window expired");

        Bet storage bet = bets[msg.sender];
        require(bet.amount > 0, "no bet found");
        require(!bet.revealed, "already revealed");

        bytes32 expectedCommitment =
            keccak256(abi.encodePacked(msg.sender, predictedYes, salt, bet.amount, address(this)));
        require(expectedCommitment == bet.commitment, "invalid commitment");

        bet.revealed = true;
        bet.predictedYes = predictedYes;

        if (predictedYes) {
            yesPool += bet.netAmount;
            totalYesShares += bet.shares;
        } else {
            noPool += bet.netAmount;
            totalNoShares += bet.shares;
        }

        emit BetRevealed(msg.sender, predictedYes, bet.netAmount, bet.shares);
    }

    /// @notice CRE Consumer resolves the market with AI consensus result.
    function resolveFromOracle(bool isYesOutcome, bytes32 sourceHash, string calldata evidenceUri)
        external
        onlyOpenMarket
    {
        require(msg.sender == creConsumer, "only CRE consumer");
        require(block.timestamp >= marketCloseTime, "market still active");
        require(yesPool + noPool > 0, "no revealed bets");
        require(settlementRequested, "settlement not requested");

        status = MarketStatus.Resolved;
        outcome = isYesOutcome ? Outcome.Yes : Outcome.No;
        resolutionSourceHash = sourceHash;
        resolutionEvidenceUri = evidenceUri;

        emit MarketResolved(outcome, sourceHash, evidenceUri);
    }

    /// @notice Request CRE workflow to settle this market. Emits log trigger event.
    function requestSettlement() external onlyOpenMarket {
        require(block.timestamp >= marketCloseTime, "market still active");
        require(yesPool + noPool > 0, "no revealed bets");
        require(!settlementRequested, "settlement already requested");

        settlementRequested = true;
        settlementRequester = msg.sender;
        settlementRequestedAt = block.timestamp;

        emit SettlementRequested(marketId, marketQuestion);
    }

    /// @notice Owner cancels the market. All bettors can claim full refunds.
    function cancelMarket(string calldata reason) external onlyOwner onlyOpenMarket {
        status = MarketStatus.Cancelled;
        emit MarketCancelled(reason);
    }

    /// @notice Reclaim funds for bets that were never revealed after the reveal window.
    function reclaimUnrevealed() external nonReentrant {
        require(block.timestamp > marketCloseTime + REVEAL_WINDOW, "reveal window still open");

        Bet storage bet = bets[msg.sender];
        require(bet.amount > 0, "no bet found");
        require(!bet.revealed, "bet was revealed");
        require(!bet.claimed, "already claimed");

        // Refund full original amount (including fee) since bet was never active
        uint256 refund = bet.amount;
        accumulatedFees -= (bet.amount - bet.netAmount); // Return fee too
        bet.claimed = true;

        paymentToken.safeTransfer(msg.sender, refund);
        emit RefundClaimed(msg.sender, refund);
    }

    /// @notice Refund if market is cancelled. Returns original deposit (fee included).
    function claimRefund() external nonReentrant {
        require(status == MarketStatus.Cancelled, "market not cancelled");

        Bet storage bet = bets[msg.sender];
        require(bet.amount > 0, "no bet found");
        require(!bet.claimed, "already claimed");

        uint256 refund = bet.amount;
        bet.claimed = true;

        paymentToken.safeTransfer(msg.sender, refund);
        emit RefundClaimed(msg.sender, refund);
    }

    /// @notice Claim payout with principal protection. Winners get deposit back + share of losers.
    function claimPayout() external nonReentrant {
        require(status == MarketStatus.Resolved, "market not resolved");

        Bet storage bet = bets[msg.sender];
        require(bet.amount > 0, "no bet found");
        require(bet.revealed, "bet not revealed");
        require(!bet.claimed, "already claimed");
        require(_isWinningBet(bet), "not winning side");

        uint256 payout = getPotentialPayout(msg.sender);
        require(payout > 0, "no payout");

        bet.claimed = true;

        paymentToken.safeTransfer(msg.sender, payout);
        emit PayoutClaimed(msg.sender, payout);
    }

    /// @notice Calculate payout: principal protection + proportional share of losing pool.
    function getPotentialPayout(address bettor) public view returns (uint256) {
        if (status != MarketStatus.Resolved) return 0;

        Bet memory bet = bets[bettor];
        if (bet.amount == 0 || !bet.revealed || bet.claimed || !_isWinningBet(bet)) {
            return 0;
        }

        uint256 winShares = outcome == Outcome.Yes ? totalYesShares : totalNoShares;
        uint256 losingPool = outcome == Outcome.Yes ? noPool : yesPool;

        if (winShares == 0) return bet.netAmount;

        // Principal protection: get net deposit back + proportional share of losing pool
        uint256 bonus = (bet.shares * losingPool) / winShares;
        return bet.netAmount + bonus;
    }

    /// @notice Owner withdraws accumulated protocol fees.
    function withdrawFees() external onlyOwner {
        uint256 fees = accumulatedFees;
        require(fees > 0, "no fees to withdraw");
        accumulatedFees = 0;
        paymentToken.safeTransfer(owner(), fees);
    }

    function _isWinningBet(Bet memory bet) internal view returns (bool) {
        if (outcome == Outcome.Yes) return bet.predictedYes;
        if (outcome == Outcome.No) return !bet.predictedYes;
        return false;
    }
}
