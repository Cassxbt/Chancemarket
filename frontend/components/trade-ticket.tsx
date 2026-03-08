"use client";

import { useEffect, useMemo, useState } from "react";
import { getContract, prepareContractCall } from "thirdweb";
import { useActiveAccount, useSendTransaction } from "thirdweb/react";
import {
  buildCommitment,
  createSaltHex,
  type HexString,
} from "@/lib/commitment";
import type { Market } from "@/lib/market-data";
import { erc20Abi } from "@/lib/private-market-abi";
import { activeChain, getPrivateMarketContract, isOnchainReady, thirdwebClient } from "@/lib/onchain";

export type TxStatus = "queued" | "running" | "confirmed" | "failed";

export interface UiTransaction {
  id: string;
  label: string;
  status: TxStatus;
  hash: string;
  timestamp: string;
}

interface TradeTicketProps {
  market: Market;
  onTransaction: (tx: UiTransaction) => void;
}

interface SavedCommit {
  predictedYes: boolean;
  saltHex: HexString;
  amountUsdc: number;
  marketAddress: string;
}

function getSavedCommit(address: string): SavedCommit | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(`pp-commit-${address}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SavedCommit;
  } catch {
    return null;
  }
}

function saveCommit(commit: SavedCommit) {
  localStorage.setItem(`pp-commit-${commit.marketAddress}`, JSON.stringify(commit));
}

function pseudoHash(seed: string): HexString {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const hex = hash.toString(16).padStart(8, "0");
  return `0x${hex.repeat(8)}`;
}

export function TradeTicket({ market, onTransaction }: TradeTicketProps) {
  const [side, setSide] = useState<"YES" | "NO">("YES");
  const [stake, setStake] = useState(10);
  const [savedCommit, setSavedCommit] = useState<SavedCommit | null>(null);

  const account = useActiveAccount();
  const { mutateAsync: sendTransactionAsync, isPending } = useSendTransaction();

  useEffect(() => {
    setSavedCommit(getSavedCommit(market.address));
  }, [market.address]);

  const marketContract = getPrivateMarketContract(market.address);

  const canUseOnchain =
    Boolean(account?.address) &&
    Boolean(marketContract) &&
    isOnchainReady();

  const isClosed = market.closeTime * 1000 <= Date.now();

  const emitMockTransaction = (label: string) => {
    const id = `${Date.now()}-${label}`;
    const hash = pseudoHash(`${market.address}-${label}-${side}-${stake}`);
    const timestamp = new Date().toISOString();
    onTransaction({ id, label, status: "queued", hash, timestamp });
    setTimeout(() => onTransaction({ id, label, status: "running", hash, timestamp }), 550);
    setTimeout(() => onTransaction({ id, label, status: "confirmed", hash, timestamp }), 1500);
  };

  const submitTransaction = async (label: string, txFactory: () => unknown) => {
    if (!canUseOnchain) {
      emitMockTransaction(label);
      return;
    }
    const id = `${Date.now()}-${label}`;
    const pendingHash = pseudoHash(`${market.address}-${label}-pending`);
    const timestamp = new Date().toISOString();
    onTransaction({ id, label, status: "queued", hash: pendingHash, timestamp });
    try {
      onTransaction({ id, label, status: "running", hash: pendingHash, timestamp });
      const tx = txFactory();
      const result = await sendTransactionAsync(tx as never);
      onTransaction({ id, label, status: "confirmed", hash: result.transactionHash, timestamp });
    } catch {
      onTransaction({ id, label, status: "failed", hash: pendingHash, timestamp });
    }
  };

  const commitPrivateBid = async () => {
    if (!marketContract || !account?.address) {
      emitMockTransaction("commit-private-bid");
      return;
    }
    const predictedYes = side === "YES";
    const amountRaw = BigInt(Math.round(stake * 1e6));
    const saltHex = createSaltHex();
    const commitment = buildCommitment({
      bettor: account.address as `0x${string}`,
      predictedYes,
      saltHex,
      amountRaw,
      marketAddress: market.address,
    });

    if (canUseOnchain && thirdwebClient) {
      const tokenAddress = process.env.NEXT_PUBLIC_USDC_ADDRESS || "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
      const usdcContract = getContract({
        client: thirdwebClient,
        chain: activeChain,
        address: tokenAddress as `0x${string}`,
        abi: erc20Abi,
      });
      await submitTransaction("approve-usdc", () =>
        prepareContractCall({
          contract: usdcContract,
          method: "approve",
          params: [market.address, amountRaw],
        }),
      );
    }

    await submitTransaction("commit-private-bid", () =>
      prepareContractCall({
        contract: marketContract,
        method: "placeBet",
        params: [commitment, amountRaw],
      }),
    );
    const commit: SavedCommit = { predictedYes, saltHex, amountUsdc: stake, marketAddress: market.address };
    saveCommit(commit);
    setSavedCommit(commit);
  };

  const revealBid = async () => {
    if (!savedCommit || !marketContract) { emitMockTransaction("reveal-bid"); return; }
    await submitTransaction("reveal-bid", () =>
      prepareContractCall({ contract: marketContract, method: "revealBet", params: [savedCommit.predictedYes, savedCommit.saltHex] }),
    );
  };

  const requestSettlement = async () => {
    if (!marketContract) { emitMockTransaction("request-settlement"); return; }
    await submitTransaction("request-settlement", () =>
      prepareContractCall({ contract: marketContract, method: "requestSettlement", params: [] }),
    );
  };

  const claimPayout = async () => {
    if (!marketContract) { emitMockTransaction("claim-payout"); return; }
    await submitTransaction("claim-payout", () =>
      prepareContractCall({ contract: marketContract, method: "claimPayout", params: [] }),
    );
  };

  const poolTotal = market.yesPool + market.noPool;
  const selectedPool = side === "YES" ? market.yesPool : market.noPool;
  const estimatedPayout = useMemo(() => {
    if (poolTotal === 0) return stake.toFixed(2);
    const share = stake / (selectedPool + stake);
    return (share * (poolTotal + stake)).toFixed(2);
  }, [poolTotal, selectedPool, stake]);

  return (
    <section className="panel" style={{ padding: 20, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontWeight: 600, fontSize: 14, letterSpacing: "-0.01em" }}>Trade</span>
        <span className="badge">
          {canUseOnchain ? "Onchain" : "Demo"}
        </span>
      </div>

      {savedCommit && (
        <div style={{
          padding: "8px 14px",
          borderRadius: 8,
          background: "var(--green-dim)",
          border: "1px solid var(--green-border)",
          fontSize: 13,
          color: "var(--green)",
          fontWeight: 500,
        }}>
          Committed {savedCommit.predictedYes ? "YES" : "NO"} &middot; {savedCommit.amountUsdc} USDC
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button
          className="btn"
          onClick={() => setSide("YES")}
          style={{
            background: side === "YES" ? "var(--green-dim)" : "rgba(255,255,255,0.02)",
            borderColor: side === "YES" ? "var(--green-border)" : "var(--border)",
            color: side === "YES" ? "var(--green)" : "var(--text-muted)",
            fontWeight: 700,
            fontSize: 14,
          }}
          type="button"
        >
          Yes
        </button>
        <button
          className="btn"
          onClick={() => setSide("NO")}
          style={{
            background: side === "NO" ? "var(--red-dim)" : "rgba(255,255,255,0.02)",
            borderColor: side === "NO" ? "var(--red-border)" : "var(--border)",
            color: side === "NO" ? "var(--red)" : "var(--text-muted)",
            fontWeight: 700,
            fontSize: 14,
          }}
          type="button"
        >
          No
        </button>
      </div>

      <div>
        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, fontWeight: 500 }}>
          Amount (USDC)
        </label>
        <input
          className="input"
          min={1}
          onChange={(event) => setStake(Number(event.target.value || 0))}
          step={1}
          type="number"
          value={stake}
        />
      </div>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "10px 14px",
        borderRadius: 8,
        background: "rgba(255,255,255,0.02)",
        border: "1px solid var(--border)",
        fontSize: 13,
      }}>
        <span style={{ color: "var(--text-muted)" }}>Est. payout</span>
        <span style={{ fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text)" }}>
          ${estimatedPayout}
        </span>
      </div>

      <div style={{ display: "grid", gap: 6, marginTop: 2 }}>
        <button
          className="btn btn-primary"
          disabled={isPending || isClosed || stake < 1}
          onClick={commitPrivateBid}
          type="button"
        >
          {isClosed ? "Market Closed" : "Commit Private Bid"}
        </button>
        <button className="btn btn-ghost" disabled={isPending || !isClosed || !savedCommit} onClick={revealBid} type="button">
          Reveal Bid
        </button>
        <button className="btn btn-ghost" disabled={isPending || !isClosed} onClick={requestSettlement} type="button">
          Request Settlement
        </button>
        <button className="btn btn-ghost" disabled={isPending} onClick={claimPayout} type="button">
          Claim Payout
        </button>
      </div>
    </section>
  );
}
