import { createThirdwebClient, defineChain, getContract } from "thirdweb";
import { privateMarketAbi, marketFactoryAbi } from "@/lib/private-market-abi";

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "11155111");
const clientId = process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID;

export const activeChain = defineChain(chainId);
export const thirdwebClient = clientId
  ? createThirdwebClient({ clientId })
  : null;

const factoryAddress = process.env.NEXT_PUBLIC_FACTORY_ADDRESS as
  | `0x${string}`
  | undefined;

export function isOnchainReady(): boolean {
  return thirdwebClient !== null;
}

export function getMarketFactoryContract() {
  if (!thirdwebClient || !factoryAddress) return null;

  return getContract({
    client: thirdwebClient,
    chain: activeChain,
    address: factoryAddress,
    abi: marketFactoryAbi,
  });
}

export function getPrivateMarketContract(address: `0x${string}`) {
  if (!thirdwebClient) return null;

  return getContract({
    client: thirdwebClient,
    chain: activeChain,
    address,
    abi: privateMarketAbi,
  });
}
