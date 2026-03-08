import { expect } from "chai";
import { ethers } from "hardhat";

describe("PrivatePredict core contracts", function () {
  async function deployFixture() {
    const [deployer, creator, bettorYes, bettorNo, forwarder] = await ethers.getSigners();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy(1_000_000_000n * 10n ** 6n);
    await usdc.waitForDeployment();

    const betAmount = 100n * 10n ** 6n; // 100 USDC
    await usdc.transfer(await bettorYes.getAddress(), betAmount * 10n);
    await usdc.transfer(await bettorNo.getAddress(), betAmount * 10n);

    const CREConsumer = await ethers.getContractFactory("CREConsumer");
    const creConsumer = await CREConsumer.connect(deployer).deploy(await forwarder.getAddress());
    await creConsumer.waitForDeployment();

    const MarketFactory = await ethers.getContractFactory("MarketFactory");
    const marketFactory = await MarketFactory.connect(deployer).deploy(
      await creConsumer.getAddress(),
      await usdc.getAddress()
    );
    await marketFactory.waitForDeployment();

    return { deployer, creator, bettorYes, bettorNo, forwarder, creConsumer, marketFactory, usdc };
  }

  it("creates a market with duration and pays winner with principal protection", async function () {
    const { creator, bettorYes, bettorNo, forwarder, creConsumer, marketFactory, usdc } = await deployFixture();

    const duration = 3600; // 1 hour
    await marketFactory.connect(creator).createMarket("Will ETH close above $4k?", duration);

    const marketAddress = await marketFactory.markets(0);
    const market = await ethers.getContractAt("PrivateMarket", marketAddress);

    expect(await market.marketId()).to.equal(0);

    const yesAmount = 100n * 10n ** 6n; // 100 USDC
    const noAmount = 100n * 10n ** 6n;

    const yesSalt = ethers.encodeBytes32String("yes-salt");
    const noSalt = ethers.encodeBytes32String("no-salt");

    // Commitment uses original amount (before fee)
    const yesCommitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorYes.getAddress(), true, yesSalt, yesAmount, marketAddress],
    );

    const noCommitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorNo.getAddress(), false, noSalt, noAmount, marketAddress],
    );

    // Approve and place bets (both in fair launch period = 1.0x shares)
    await usdc.connect(bettorYes).approve(marketAddress, yesAmount);
    await market.connect(bettorYes).placeBet(yesCommitment, yesAmount);

    await usdc.connect(bettorNo).approve(marketAddress, noAmount);
    await market.connect(bettorNo).placeBet(noCommitment, noAmount);

    // Check fee was deducted: 1% of 100 USDC = 1 USDC
    const yesBet = await market.bets(await bettorYes.getAddress());
    expect(yesBet.amount).to.equal(yesAmount);
    expect(yesBet.netAmount).to.equal(99n * 10n ** 6n); // 99 USDC after 1% fee
    expect(yesBet.shares).to.equal(99n * 10n ** 6n);    // 1.0x in fair launch

    // Advance past close time
    await ethers.provider.send("evm_increaseTime", [3700]);
    await ethers.provider.send("evm_mine", []);

    await market.connect(bettorYes).revealBet(true, yesSalt);
    await market.connect(bettorNo).revealBet(false, noSalt);

    // Check pools
    expect(await market.yesPool()).to.equal(99n * 10n ** 6n);
    expect(await market.noPool()).to.equal(99n * 10n ** 6n);

    await market.connect(creator).requestSettlement();

    const reportData = ethers.AbiCoder.defaultAbiCoder().encode(
      ["address", "bool", "uint16", "string"],
      [marketAddress, true, 8500, "gemini:resp123|openai:resp456"],
    );

    const metadata = ethers.solidityPacked(
      ["bytes32", "bytes10", "address"],
      [ethers.ZeroHash, "0x00000000000000000000", ethers.ZeroAddress],
    );

    await creConsumer.connect(forwarder).onReport(metadata, reportData);
    expect(await market.status()).to.equal(1); // Resolved

    // Principal protection payout:
    // Winner gets: principal (99 USDC) + (shares/totalWinShares * losingPool)
    // = 99 + (99/99 * 99) = 99 + 99 = 198 USDC
    const payout = await market.getPotentialPayout(await bettorYes.getAddress());
    expect(payout).to.equal(198n * 10n ** 6n);

    const balBefore = await usdc.balanceOf(await bettorYes.getAddress());
    await market.connect(bettorYes).claimPayout();
    const balAfter = await usdc.balanceOf(await bettorYes.getAddress());
    expect(balAfter - balBefore).to.equal(198n * 10n ** 6n);

    await expect(market.connect(bettorNo).claimPayout()).to.be.revertedWith("not winning side");
  });

  it("applies time-weighted shares correctly (early vs late bettor)", async function () {
    const { creator, bettorYes, bettorNo, forwarder, creConsumer, marketFactory, usdc } = await deployFixture();

    const duration = 1000; // ~16 minutes
    await marketFactory.connect(creator).createMarket("Time-weighted test", duration);

    const marketAddress = await marketFactory.markets(0);
    const market = await ethers.getContractAt("PrivateMarket", marketAddress);

    const amount = 100n * 10n ** 6n;
    const netAmount = 99n * 10n ** 6n; // after 1% fee

    // BettorYes bets immediately (in fair launch = 1.0x)
    const yesSalt = ethers.encodeBytes32String("yes-salt");
    const yesCommitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorYes.getAddress(), true, yesSalt, amount, marketAddress],
    );
    await usdc.connect(bettorYes).approve(marketAddress, amount);
    await market.connect(bettorYes).placeBet(yesCommitment, amount);

    const yesBet = await market.bets(await bettorYes.getAddress());
    expect(yesBet.shares).to.equal(netAmount); // 1.0x during fair launch

    // Advance to 60% of duration (well into decay period)
    await ethers.provider.send("evm_increaseTime", [600]);
    await ethers.provider.send("evm_mine", []);

    // BettorNo bets late (should get fewer shares)
    const noSalt = ethers.encodeBytes32String("no-salt");
    const noCommitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorNo.getAddress(), true, noSalt, amount, marketAddress],
    );
    await usdc.connect(bettorNo).approve(marketAddress, amount);
    await market.connect(bettorNo).placeBet(noCommitment, amount);

    const noBet = await market.bets(await bettorNo.getAddress());
    // Late bettor should have fewer shares than early bettor
    expect(noBet.shares).to.be.lt(yesBet.shares);
    // But still more than 0.2x floor
    expect(noBet.shares).to.be.gt((netAmount * 2000n) / 10000n);
  });

  it("rejects onReport from non-forwarder address", async function () {
    const { creator, creConsumer, marketFactory } = await deployFixture();

    const duration = 3600;
    await marketFactory.connect(creator).createMarket("Test market", duration);
    const marketAddress = await marketFactory.markets(0);

    const reportData = ethers.AbiCoder.defaultAbiCoder().encode(
      ["address", "bool", "uint16", "string"],
      [marketAddress, true, 9000, "test-response"],
    );

    const metadata = ethers.solidityPacked(
      ["bytes32", "bytes10", "address"],
      [ethers.ZeroHash, "0x00000000000000000000", ethers.ZeroAddress],
    );

    await expect(
      creConsumer.connect(creator).onReport(metadata, reportData),
    ).to.be.revertedWithCustomError(creConsumer, "InvalidSender");
  });

  it("rejects bets below minimum amount", async function () {
    const { creator, bettorYes, marketFactory, usdc } = await deployFixture();

    const duration = 3600;
    await marketFactory.connect(creator).createMarket("Min bet test", duration);
    const marketAddress = await marketFactory.markets(0);
    const market = await ethers.getContractAt("PrivateMarket", marketAddress);

    const tinyAmount = 100n; // 0.0001 USDC — below MIN_BET of 1 USDC
    const salt = ethers.encodeBytes32String("tiny-salt");
    const commitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorYes.getAddress(), true, salt, tinyAmount, marketAddress],
    );

    await usdc.connect(bettorYes).approve(marketAddress, tinyAmount);
    await expect(
      market.connect(bettorYes).placeBet(commitment, tinyAmount),
    ).to.be.revertedWith("below minimum bet");
  });

  it("returns full amount (including fee) when market is cancelled", async function () {
    const { creator, bettorYes, marketFactory, usdc } = await deployFixture();

    const duration = 3600;
    await marketFactory.connect(creator).createMarket("Will BTC hit $150k?", duration);

    const marketAddress = await marketFactory.markets(0);
    const market = await ethers.getContractAt("PrivateMarket", marketAddress);

    const amount = 50n * 10n ** 6n; // 50 USDC
    const salt = ethers.encodeBytes32String("cancel-salt");
    const commitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorYes.getAddress(), true, salt, amount, marketAddress],
    );

    await usdc.connect(bettorYes).approve(marketAddress, amount);
    await market.connect(bettorYes).placeBet(commitment, amount);
    await market.connect(creator).cancelMarket("invalid oracle source");

    // Full refund including fee
    const balBefore = await usdc.balanceOf(await bettorYes.getAddress());
    await market.connect(bettorYes).claimRefund();
    const balAfter = await usdc.balanceOf(await bettorYes.getAddress());
    expect(balAfter - balBefore).to.equal(amount); // Full 50 USDC back
  });

  it("assigns sequential market IDs", async function () {
    const { creator, marketFactory } = await deployFixture();

    const duration = 3600;
    await marketFactory.connect(creator).createMarket("Market A", duration);
    await marketFactory.connect(creator).createMarket("Market B", duration);

    const marketA = await ethers.getContractAt("PrivateMarket", await marketFactory.markets(0));
    const marketB = await ethers.getContractAt("PrivateMarket", await marketFactory.markets(1));

    expect(await marketA.marketId()).to.equal(0);
    expect(await marketB.marketId()).to.equal(1);
  });

  it("rejects invalid durations", async function () {
    const { creator, marketFactory } = await deployFixture();

    // Too short (1 minute < 5 minute minimum)
    await expect(
      marketFactory.connect(creator).createMarket("Too short", 60),
    ).to.be.revertedWith("invalid duration");

    // Too long (31 days > 30 day maximum)
    await expect(
      marketFactory.connect(creator).createMarket("Too long", 31 * 24 * 60 * 60),
    ).to.be.revertedWith("invalid duration");
  });

  it("allows fee withdrawal by owner", async function () {
    const { creator, bettorYes, marketFactory, usdc } = await deployFixture();

    const duration = 3600;
    await marketFactory.connect(creator).createMarket("Fee test", duration);

    const marketAddress = await marketFactory.markets(0);
    const market = await ethers.getContractAt("PrivateMarket", marketAddress);

    const amount = 100n * 10n ** 6n;
    const salt = ethers.encodeBytes32String("fee-salt");
    const commitment = ethers.solidityPackedKeccak256(
      ["address", "bool", "bytes32", "uint256", "address"],
      [await bettorYes.getAddress(), true, salt, amount, marketAddress],
    );

    await usdc.connect(bettorYes).approve(marketAddress, amount);
    await market.connect(bettorYes).placeBet(commitment, amount);

    // 1% of 100 USDC = 1 USDC fee
    expect(await market.accumulatedFees()).to.equal(1n * 10n ** 6n);

    const balBefore = await usdc.balanceOf(await creator.getAddress());
    await market.connect(creator).withdrawFees();
    const balAfter = await usdc.balanceOf(await creator.getAddress());
    expect(balAfter - balBefore).to.equal(1n * 10n ** 6n);
  });
});
