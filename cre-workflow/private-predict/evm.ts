// evm.ts
// EVM on-chain settlement for PrivatePredict.
// Encodes the resolution report, signs with ECDSA, and submits to CREConsumer via writeReport.

import {
  cre,
  type Runtime,
  getNetwork,
  bytesToHex,
  hexToBase64,
} from "@chainlink/cre-sdk";
import { encodeAbiParameters, parseAbiParameters } from "viem";
import { type Config, type AggregatedResult } from "./types";

// ABI-encode the settlement report for CREConsumer._processReport()
// Format: (address market, bool isYesOutcome, uint16 confidence, string responseId)
function makeReportData(
  marketAddress: string,
  isYesOutcome: boolean,
  confidence: number,
  responseId: string
) {
  return encodeAbiParameters(
    parseAbiParameters(
      "address market, bool isYesOutcome, uint16 confidence, string responseId"
    ),
    [marketAddress as `0x${string}`, isYesOutcome, confidence, responseId]
  );
}

// Submit the AI resolution on-chain via CRE's EVM Write capability
export function submitSettlement(
  runtime: Runtime<Config>,
  marketAddress: string,
  result: AggregatedResult
): string {
  const evmCfg = runtime.config.evms[0];

  const network = getNetwork({
    chainFamily: "evm",
    chainSelectorName: evmCfg.chainSelectorName,
    isTestnet: true,
  });
  if (!network)
    throw new Error(`Unknown chain: ${evmCfg.chainSelectorName}`);

  const evmClient = new cre.capabilities.EVMClient(
    network.chainSelector.selector
  );

  const reportData = makeReportData(
    marketAddress,
    result.isYesOutcome,
    result.confidence,
    result.responseId
  );

  runtime.log(
    `Writing report: market=${marketAddress}, outcome=${result.isYesOutcome ? "YES" : "NO"}, confidence=${result.confidence}`
  );

  // Sign the report using ECDSA + keccak256
  const reportResponse = runtime
    .report({
      encodedPayload: hexToBase64(reportData),
      encoderName: "evm",
      signingAlgo: "ecdsa",
      hashingAlgo: "keccak256",
    })
    .result();

  // Submit signed report to CREConsumer contract via onReport()
  const writeResult = evmClient
    .writeReport(runtime, {
      receiver: evmCfg.consumerAddress,
      report: reportResponse,
      gasConfig: {
        gasLimit: evmCfg.gasLimit,
      },
    })
    .result();

  const txHash = bytesToHex(writeResult.txHash ?? new Uint8Array(32));
  runtime.log(`Settlement tx: ${txHash}`);

  return txHash;
}
