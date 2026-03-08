import { ethers } from "hardhat";

// Sepolia USDC (Circle official)
const SEPOLIA_USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with:", deployer.address);

  // CRE forwarder address — set via FORWARDER_ADDRESS env var for testnet,
  // or defaults to deployer for local testing.
  const forwarder = process.env.FORWARDER_ADDRESS || deployer.address;
  if (forwarder === deployer.address) {
    console.log("WARNING: Using deployer as forwarder — for local testing only");
  }
  console.log("Forwarder:", forwarder);

  // Payment token: use Sepolia USDC on testnet, or deploy MockUSDC for local
  const networkName = (await ethers.provider.getNetwork()).name;
  let tokenAddress: string;

  if (networkName === "sepolia") {
    tokenAddress = process.env.USDC_ADDRESS || SEPOLIA_USDC;
    console.log("Using Sepolia USDC:", tokenAddress);
  } else {
    // Local hardhat or any other network — deploy mock
    const mockUsdcFactory = await ethers.getContractFactory("MockUSDC");
    const mockUsdc = await mockUsdcFactory.deploy(1_000_000_000n * 10n ** 6n);
    await mockUsdc.waitForDeployment();
    tokenAddress = await mockUsdc.getAddress();
    console.log("Deployed MockUSDC:", tokenAddress);
  }

  // Deploy CREConsumer
  const creConsumerFactory = await ethers.getContractFactory("CREConsumer");
  const creConsumer = await creConsumerFactory.deploy(forwarder);
  await creConsumer.waitForDeployment();
  console.log("CREConsumer:", await creConsumer.getAddress());

  // Deploy MarketFactory with consumer + token addresses
  const marketFactoryFactory = await ethers.getContractFactory("MarketFactory");
  const marketFactory = await marketFactoryFactory.deploy(
    await creConsumer.getAddress(),
    tokenAddress
  );
  await marketFactory.waitForDeployment();
  console.log("MarketFactory:", await marketFactory.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
