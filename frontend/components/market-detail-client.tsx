"use client";

import { useMemo, useState } from "react";
import { EvidencePanel } from "@/components/evidence-panel";
import { TradeTicket, type UiTransaction } from "@/components/trade-ticket";
import { TransactionDrawer } from "@/components/transaction-drawer";
import { formatUsdc } from "@/lib/format";
import type { Market } from "@/lib/market-data";

interface MarketDetailClientProps {
  market: Market;
}

function poolPercent(yes: number, no: number): number {
  const total = yes + no;
  if (total === 0) return 50;
  return Math.round((yes / total) * 100);
}

function formatTimeFromTs(unix: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(unix * 1000));
}

function countdownFromTs(closeTimeUnix: number): string {
  const diff = closeTimeUnix * 1000 - Date.now();
  if (diff <= 0) return "Closed";
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days}d ${hours}h`;
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m`;
}

export function MarketDetailClient({ market }: MarketDetailClientProps) {
  const [transactions, setTransactions] = useState<UiTransaction[]>([]);

  const orderedTransactions = useMemo(
    () => [...transactions].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1)),
    [transactions],
  );

  const upsertTransaction = (next: UiTransaction) => {
    setTransactions((prev) => {
      const index = prev.findIndex((item) => item.id === next.id);
      if (index === -1) return [next, ...prev];
      const copy = [...prev];
      copy[index] = next;
      return copy;
    });
  };

  const yesPct = poolPercent(market.yesPool, market.noPool);
  const isClosed = market.closeTime * 1000 <= Date.now();

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <section className="panel" style={{ padding: 24, display: "grid", gap: 16 }}>
        <div className="market-meta">
          <span className="market-chip">
            {isClosed ? "Closed" : `Closes ${countdownFromTs(market.closeTime)}`}
          </span>
          <span className="market-chip">{formatTimeFromTs(market.closeTime)}</span>
          {market.phase !== "open" && (
            <span
              className={`status ${market.phase === "resolved" ? "status-confirmed" : "status-running"}`}
              style={{ marginLeft: 6 }}
            >
              {market.phase === "resolved" ? "Resolved" : market.phase === "reveal" ? "Reveal Phase" : "Settling"}
            </span>
          )}
        </div>

        <h2 style={{
          margin: 0,
          fontSize: 22,
          fontWeight: 700,
          lineHeight: 1.3,
          fontFamily: "var(--font-display)",
          letterSpacing: "-0.025em",
        }}>
          {market.question}
        </h2>

        <p style={{
          margin: 0,
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
          fontSize: 12,
        }}>
          Contract: {market.address}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          <div className="kpi">
            <div className="kpi-label">Yes</div>
            <div className="kpi-value" style={{ color: "var(--green)" }}>{yesPct}%</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">No</div>
            <div className="kpi-value" style={{ color: "var(--red)" }}>{100 - yesPct}%</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Volume</div>
            <div className="kpi-value">{formatUsdc(market.totalCommitted)}</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Privacy</div>
            <div className="kpi-value" style={{ fontSize: 14 }}>Commit-Reveal</div>
          </div>
        </div>

        <div className="prob-bar" style={{ height: 5 }}>
          <div className="prob-bar-yes" style={{ width: `${yesPct}%` }} />
          <div className="prob-bar-no" style={{ width: `${100 - yesPct}%` }} />
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 14 }}>
        <EvidencePanel evidence={market.evidence} />
        <div style={{ display: "grid", gap: 14 }}>
          <TradeTicket market={market} onTransaction={upsertTransaction} />
          <TransactionDrawer transactions={orderedTransactions} />
        </div>
      </section>
    </div>
  );
}
