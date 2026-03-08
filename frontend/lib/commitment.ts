import { encodePacked, keccak256 } from "thirdweb/utils";

export type HexString = `0x${string}`;

interface CommitmentInput {
  bettor: `0x${string}`;
  predictedYes: boolean;
  saltHex: HexString;
  amountRaw: bigint;
  marketAddress: `0x${string}`;
}

export function createSaltHex(): HexString {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);

  const hex = Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return `0x${hex}`;
}

export function buildCommitment({
  bettor,
  predictedYes,
  saltHex,
  amountRaw,
  marketAddress,
}: CommitmentInput): HexString {
  const packed = encodePacked(
    ["address", "bool", "bytes32", "uint256", "address"],
    [bettor, predictedYes, saltHex, amountRaw, marketAddress],
  );

  return keccak256(packed);
}
