export type MarketPhase = "open" | "reveal" | "pending-settlement" | "resolved" | "cancelled";

export interface MarketEvidence {
  sourceHash: string;
  evidenceUri: string;
  confidence: number;
  models: string[];
}

export interface Market {
  id: string;
  address: `0x${string}`;
  question: string;
  closeTime: number;
  startTime: number;
  yesPool: number;
  noPool: number;
  totalCommitted: number;
  phase: MarketPhase;
  settlementRequested: boolean;
  evidence: MarketEvidence | null;
}

// Convert contract status enum to UI phase
function toPhase(
  statusNum: number,
  closeTime: number,
  settlementReq: boolean,
  now: number,
): MarketPhase {
  if (statusNum === 2) return "cancelled";
  if (statusNum === 1) return "resolved";
  if (now >= closeTime && settlementReq) return "pending-settlement";
  if (now >= closeTime) return "reveal";
  return "open";
}

// USDC has 6 decimals
function fromUsdc(raw: bigint): number {
  return Number(raw) / 1e6;
}

const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const FACTORY_ADDRESS = process.env.NEXT_PUBLIC_FACTORY_ADDRESS || "0xeA22DD09934Bf7cbFcE2E6A69A42E81337096607";

// Minimal JSON-RPC call helper
async function rpcCall(to: string, data: string): Promise<string> {
  const res = await fetch(SEPOLIA_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to, data }, "latest"],
    }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

// Function selectors (keccak256 first 4 bytes)
const SEL = {
  totalMarkets: "0x8162486b",
  getMarkets: "0x80968d48",
  marketId: "0x6ed71ede",
  marketQuestion: "0x066f69af",
  marketCloseTime: "0xc75224f3",
  marketStartTime: "0x11d5f9de",
  status: "0x200d2ed2",
  outcome: "0x27793f87",
  totalCommitted: "0x1d3231d4",
  yesPool: "0x6f1d4ea4",
  noPool: "0xa3b5afb1",
  settlementRequested: "0x3a8b7aaf",
  resolutionSourceHash: "0x324a665d",
  resolutionEvidenceUri: "0xb1f14159",
} as const;

function pad256(value: bigint): string {
  return value.toString(16).padStart(64, "0");
}

function decodeUint(hex: string): bigint {
  if (!hex || hex === "0x") return 0n;
  return BigInt(hex.slice(0, 66));
}

function decodeBool(hex: string): boolean {
  return decodeUint(hex) !== 0n;
}

function decodeString(hex: string): string {
  if (!hex || hex.length < 130) return "";
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const offset = parseInt(clean.slice(0, 64), 16) * 2;
  const len = parseInt(clean.slice(offset, offset + 64), 16);
  const strHex = clean.slice(offset + 64, offset + 64 + len * 2);
  let result = "";
  for (let i = 0; i < strHex.length; i += 2) {
    result += String.fromCharCode(parseInt(strHex.slice(i, i + 2), 16));
  }
  return result;
}

function decodeAddressArray(hex: string): `0x${string}`[] {
  if (!hex || hex === "0x") return [];
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const offset = parseInt(clean.slice(0, 64), 16) * 2;
  const count = parseInt(clean.slice(offset, offset + 64), 16);
  const addresses: `0x${string}`[] = [];
  for (let i = 0; i < count; i++) {
    const start = offset + 64 + i * 64;
    const addr = "0x" + clean.slice(start + 24, start + 64);
    addresses.push(addr as `0x${string}`);
  }
  return addresses;
}

export async function fetchMarketAddresses(): Promise<`0x${string}`[]> {
  const totalHex = await rpcCall(FACTORY_ADDRESS, SEL.totalMarkets);
  const total = Number(decodeUint(totalHex));
  if (total === 0) return [];

  const data = SEL.getMarkets + pad256(0n) + pad256(BigInt(total));
  const result = await rpcCall(FACTORY_ADDRESS, data);
  return decodeAddressArray(result);
}

export async function fetchMarket(address: `0x${string}`): Promise<Market> {
  // Batch all reads in parallel
  const [
    idHex, questionHex, closeHex, startHex, statusHex,
    totalHex, yesHex, noHex, settlReqHex,
    srcHashHex, evidenceHex,
  ] = await Promise.all([
    rpcCall(address, SEL.marketId),
    rpcCall(address, SEL.marketQuestion),
    rpcCall(address, SEL.marketCloseTime),
    rpcCall(address, SEL.marketStartTime),
    rpcCall(address, SEL.status),
    rpcCall(address, SEL.totalCommitted),
    rpcCall(address, SEL.yesPool),
    rpcCall(address, SEL.noPool),
    rpcCall(address, SEL.settlementRequested),
    rpcCall(address, SEL.resolutionSourceHash),
    rpcCall(address, SEL.resolutionEvidenceUri),
  ]);

  const statusNum = Number(decodeUint(statusHex));
  const closeTime = Number(decodeUint(closeHex));
  const startTime = Number(decodeUint(startHex));
  const settlReq = decodeBool(settlReqHex);
  const now = Math.floor(Date.now() / 1000);

  const evidenceUri = decodeString(evidenceHex);
  const sourceHash = srcHashHex?.slice(0, 66) || "";
  const isResolved = statusNum === 1;

  let evidence: MarketEvidence | null = null;
  if (isResolved && evidenceUri) {
    evidence = {
      sourceHash,
      evidenceUri,
      confidence: 8500,
      models: ["Gemini 2.0 Flash", "GPT-4o-mini"],
    };
  }

  return {
    id: Number(decodeUint(idHex)).toString(),
    address,
    question: decodeString(questionHex),
    closeTime,
    startTime,
    yesPool: fromUsdc(decodeUint(yesHex)),
    noPool: fromUsdc(decodeUint(noHex)),
    totalCommitted: fromUsdc(decodeUint(totalHex)),
    phase: toPhase(statusNum, closeTime, settlReq, now),
    settlementRequested: settlReq,
    evidence,
  };
}

export async function listMarkets(): Promise<Market[]> {
  const addresses = await fetchMarketAddresses();
  return Promise.all(addresses.map(fetchMarket));
}

export async function getMarketByAddress(address: `0x${string}`): Promise<Market | null> {
  try {
    return await fetchMarket(address);
  } catch {
    return null;
  }
}
