"use client";

import { AppShell } from "@/components/app-shell";

export default function PortfolioPage() {
  return (
    <AppShell
      subtitle="View your active positions and claim payouts."
      title="Portfolio"
    >
      <section
        className="panel"
        style={{ padding: "1.25rem", display: "grid", gap: "1rem" }}
      >
        <p style={{ color: "var(--text-muted)", fontSize: 14, margin: 0, lineHeight: 1.7 }}>
          Your positions are tracked per-market. Visit a market page to see your
          committed bet, reveal status, and claim payouts.
        </p>
        <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
          Bet data is stored in your connected wallet via the commit-reveal scheme.
          Salts are saved in browser localStorage.
        </p>
      </section>
    </AppShell>
  );
}
