import { ethers } from "hardhat";

async function main() {
  const factoryAddress = process.env.NEXT_PUBLIC_FACTORY_ADDRESS;
  if (!factoryAddress) throw new Error("NEXT_PUBLIC_FACTORY_ADDRESS not set");

  const factory = await ethers.getContractAt("MarketFactory", factoryAddress);

  // Markets with different durations (in seconds)
  const markets = [
    {
      question: "Will the Fed deliver at least one rate cut by June 2026?",
      duration: 7 * 24 * 60 * 60, // 7 days
    },
    {
      question: "Will G7 announce expanded coordinated sanctions before Aug 2026?",
      duration: 24 * 60 * 60, // 24 hours
    },
    {
      question: "Will Nigeria headline CPI print below 20% by Dec 2026?",
      duration: 7 * 24 * 60 * 60, // 7 days
    },
  ];

  for (const { question, duration } of markets) {
    const durationLabel = duration >= 86400 ? `${duration / 86400}d` : `${duration / 3600}h`;
    console.log(`Creating market (${durationLabel}): "${question}"`);
    const tx = await factory.createMarket(question, duration);
    const receipt = await tx.wait();

    const event = receipt?.logs.find((log: { fragment?: { name: string } }) => {
      try {
        const parsed = factory.interface.parseLog({ topics: [...log.topics], data: log.data });
        return parsed?.name === "MarketCreated";
      } catch {
        return false;
      }
    });

    if (event) {
      const parsed = factory.interface.parseLog({ topics: [...event.topics], data: event.data });
      console.log(`  Market address: ${parsed?.args.market}`);
      console.log(`  TX: ${receipt?.hash}`);
    }
  }

  const total = await factory.totalMarkets();
  console.log(`\nTotal markets: ${total}`);

  const allMarkets = await factory.getMarkets(0, Number(total));
  console.log("All market addresses:", allMarkets);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
