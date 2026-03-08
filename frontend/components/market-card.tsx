"use client";

import Link from "next/link";
import { formatUsdc } from "@/lib/format";
import type { Market } from "@/lib/market-data";

interface MarketCardProps {
  market: Market;
}

function poolPercent(yes: number, no: number): { yesPct: number; noPct: number } {
  const total = yes + no;
  if (total === 0) return { yesPct: 50, noPct: 50 };
  return {
    yesPct: Math.round((yes / total) * 100),
    noPct: Math.round((no / total) * 100),
  };
}

function formatCountdownFromTs(closeTimeUnix: number): string {
  const diff = closeTimeUnix * 1000 - Date.now();
  if (diff <= 0) return "Closed";
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days}d ${hours}h`;
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m`;
}

export function MarketCard({ market }: MarketCardProps) {
  const { yesPct, noPct } = poolPercent(market.yesPool, market.noPool);
  const isClosed = market.closeTime * 1000 <= Date.now();

  return (
    <Link href={`/market/${market.address}`} style={{ textDecoration: "none" }}>
      <article className="market-card panel">
        <div className="market-meta">
          <span className="market-chip">
            {isClosed ? "Closed" : formatCountdownFromTs(market.closeTime)}
          </span>
          {market.phase === "pending-settlement" && (
            <span className="status status-running" style={{ marginLeft: 6 }}>Settling</span>
          )}
          {market.phase === "resolved" && (
            <span className="status status-confirmed" style={{ marginLeft: 6 }}>Resolved</span>
          )}
          {market.phase === "reveal" && (
            <span className="status status-running" style={{ marginLeft: 6 }}>Reveal</span>
          )}
        </div>

        <h2 className="market-question">{market.question}</h2>

        <div className="odds-row">
          <div className="odds-pill odds-yes">
            <small>Yes</small>
            <b>{yesPct}%</b>
          </div>
          <div className="odds-pill odds-no">
            <small>No</small>
            <b>{noPct}%</b>
          </div>
        </div>

        <div className="prob-bar">
          <div className="prob-bar-yes" style={{ width: `${yesPct}%` }} />
          <div className="prob-bar-no" style={{ width: `${noPct}%` }} />
        </div>

        <div className="card-footer">
          <span>{formatUsdc(market.totalCommitted)} vol</span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-muted)" }}>
            #{market.id}
          </span>
        </div>
      </article>
    </Link>
  );
}
