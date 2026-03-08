"use client";

import { useState } from "react";
import { prepareContractCall } from "thirdweb";
import { useActiveAccount, useSendTransaction } from "thirdweb/react";
import { AppShell } from "@/components/app-shell";
import { getMarketFactoryContract, isOnchainReady } from "@/lib/onchain";

const DURATION_OPTIONS = [
  { label: "5 minutes", value: 300 },
  { label: "30 minutes", value: 1800 },
  { label: "1 hour", value: 3600 },
  { label: "24 hours", value: 86400 },
  { label: "7 days", value: 604800 },
  { label: "30 days", value: 2592000 },
];

export default function CreateMarketPage() {
  const [question, setQuestion] = useState("");
  const [duration, setDuration] = useState(86400);
  const [result, setResult] = useState<string | null>(null);

  const account = useActiveAccount();
  const { mutateAsync: sendTransactionAsync, isPending } = useSendTransaction();
  const factory = getMarketFactoryContract();

  const canCreate = isOnchainReady() && Boolean(account) && Boolean(factory) && question.trim().length > 0;

  const handleCreate = async () => {
    if (!factory || !account) return;
    setResult(null);

    try {
      const tx = prepareContractCall({
        contract: factory,
        method: "createMarket",
        params: [question.trim(), BigInt(duration)],
      });
      const receipt = await sendTransactionAsync(tx as never);
      setResult(`Market created. TX: ${receipt.transactionHash}`);
      setQuestion("");
    } catch (err) {
      setResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <AppShell
      subtitle="Create a new prediction market on-chain."
      title="Create Market"
    >
      <section className="panel" style={{ padding: 24, display: "grid", gap: 16, maxWidth: 560 }}>
        <div>
          <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, fontWeight: 500 }}>
            Market Question
          </label>
          <input
            className="input"
            placeholder="Will ETH trade above $5,000 by end of Q3 2026?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </div>

        <div>
          <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, fontWeight: 500 }}>
            Duration
          </label>
          <select
            className="input"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        <div style={{
          padding: "10px 14px",
          borderRadius: 8,
          background: "rgba(255,255,255,0.02)",
          border: "1px solid var(--border)",
          fontSize: 13,
          color: "var(--text-muted)",
        }}>
          Fee: 1% on each bet. Time-weighted shares reward early bettors.
          Markets are resolved via CRE multi-model AI consensus (Gemini + GPT-4o).
        </div>

        <button
          className="btn btn-primary"
          disabled={!canCreate || isPending}
          onClick={handleCreate}
          type="button"
        >
          {isPending ? "Creating..." : !account ? "Connect Wallet" : "Create Market"}
        </button>

        {result && (
          <div style={{
            padding: "8px 14px",
            borderRadius: 8,
            background: result.startsWith("Error") ? "var(--red-dim)" : "var(--green-dim)",
            border: `1px solid ${result.startsWith("Error") ? "var(--red-border)" : "var(--green-border)"}`,
            fontSize: 13,
            color: result.startsWith("Error") ? "var(--red)" : "var(--green)",
            fontFamily: "var(--font-mono)",
            wordBreak: "break-all",
          }}>
            {result}
          </div>
        )}
      </section>
    </AppShell>
  );
}
