"use client";

import { useMemo, useState } from "react";
import { MarketCard } from "@/components/market-card";
import type { Market } from "@/lib/market-data";

type SortMode = "pool" | "close";
type PhaseFilter = "all" | "open" | "reveal" | "resolved";

interface MarketsBoardProps {
  markets: Market[];
}

export function MarketsBoard({ markets }: MarketsBoardProps) {
  const [query, setQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>("all");
  const [sort, setSort] = useState<SortMode>("pool");

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return [...markets]
      .filter((market) => {
        if (phaseFilter !== "all" && market.phase !== phaseFilter) return false;
        if (!normalized) return true;
        return market.question.toLowerCase().includes(normalized);
      })
      .sort((left, right) => {
        if (sort === "close") return left.closeTime - right.closeTime;
        return right.totalCommitted - left.totalCommitted;
      });
  }, [phaseFilter, markets, query, sort]);

  const phases: { label: string; value: PhaseFilter }[] = [
    { label: "All", value: "all" },
    { label: "Open", value: "open" },
    { label: "Reveal", value: "reveal" },
    { label: "Resolved", value: "resolved" },
  ];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="filter-bar">
        <input
          aria-label="Search markets"
          className="input"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search markets..."
          value={query}
        />
        <select
          aria-label="Sort"
          className="input"
          onChange={(event) => setSort(event.target.value as SortMode)}
          style={{ width: "auto", minWidth: 130 }}
          value={sort}
        >
          <option value="pool">By Volume</option>
          <option value="close">Closing Soon</option>
        </select>
      </div>

      <nav className="category-tabs">
        {phases.map((item) => (
          <button
            key={item.value}
            data-active={phaseFilter === item.value}
            className="category-tab"
            onClick={() => setPhaseFilter(item.value)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="market-grid">
        {filtered.length === 0 ? (
          <div style={{ padding: "40px 16px", color: "var(--text-muted)", textAlign: "center", gridColumn: "1 / -1" }}>
            {markets.length === 0
              ? "No markets deployed yet. Create one to get started."
              : "No markets match your filters."}
          </div>
        ) : (
          filtered.map((market) => (
            <MarketCard key={market.address} market={market} />
          ))
        )}
      </div>
    </div>
  );
}
