import {
  cre,
  type Runtime,
  Runner,
  getNetwork,
  bytesToHex,
  type EVMLog,
} from "@chainlink/cre-sdk";
import { keccak256, toHex, decodeEventLog, parseAbi } from "viem";
import { configSchema, type Config } from "./types";
import { resolveWithAI } from "./ai-resolver";
import { submitSettlement } from "./evm";

const eventAbi = parseAbi([
  "event SettlementRequested(uint256 indexed marketId, string question)",
]);
const eventSignature = "SettlementRequested(uint256,string)";

const onLogTrigger = (runtime: Runtime<Config>, log: EVMLog): string => {
  try {
    const topics = log.topics.map((t) => bytesToHex(t)) as [
      `0x${string}`,
      ...`0x${string}`[],
    ];
    const data = bytesToHex(log.data);
    const decoded = decodeEventLog({ abi: eventAbi, data, topics });

    // Extract the actual market address from the log emitter
    const marketAddress = bytesToHex(log.address);
    const marketId = decoded.args.marketId as bigint;
    const question = decoded.args.question as string;

    runtime.log(`Settlement requested for market ${marketId} (${marketAddress}): "${question}"`);

    const aiResult = resolveWithAI(
      runtime,
      marketId.toString(),
      question
    );

    if (aiResult.consensus === "DISAGREE") {
      runtime.log(
        "WARNING: Models disagree. Submitting INCONCLUSIVE result."
      );
    }

    // Pass the actual market address from the log, not a hardcoded config value
    const txHash = submitSettlement(runtime, marketAddress, aiResult);

    return `Market ${marketId} settled. Consensus: ${aiResult.consensus}. TX: ${txHash}`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    runtime.log(`onLogTrigger error: ${msg}`);
    throw err;
  }
};

const initWorkflow = (config: Config) => {
  const network = getNetwork({
    chainFamily: "evm",
    chainSelectorName: config.evms[0].chainSelectorName,
    isTestnet: true,
  });

  if (!network) {
    throw new Error(
      `Network not found: ${config.evms[0].chainSelectorName}`
    );
  }

  const evmClient = new cre.capabilities.EVMClient(
    network.chainSelector.selector
  );

  const topicHash = keccak256(toHex(eventSignature));

  // Listen for SettlementRequested logs from any market created by the factory.
  // Individual PrivateMarket contracts emit this event; CRE captures the log
  // and passes log.address so we resolve the correct market.
  return [
    cre.handler(
      evmClient.logTrigger({
        addresses: config.evms[0].marketAddresses,
        topics: [{ values: [topicHash] }],
        confidence: "CONFIDENCE_LEVEL_FINALIZED",
      }),
      onLogTrigger
    ),
  ];
};

// Entry point
export async function main() {
  const runner = await Runner.newRunner<Config>({ configSchema });
  await runner.run(initWorkflow);
}

main();
