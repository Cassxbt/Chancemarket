import type { UiTransaction } from "@/components/trade-ticket";
import { formatTime, shortHash } from "@/lib/format";

interface TransactionDrawerProps {
  transactions: UiTransaction[];
}

export function TransactionDrawer({ transactions }: TransactionDrawerProps) {
  return (
    <section className="panel" style={{ padding: 20, display: "grid", gap: 12 }}>
      <span style={{ fontWeight: 600, fontSize: 14, letterSpacing: "-0.01em" }}>
        Transactions
      </span>

      {transactions.length === 0 ? (
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
          No transaction events yet.
        </p>
      ) : (
        transactions.map((tx) => (
          <div className="tx-row" key={tx.id}>
            <div>
              <strong style={{ fontSize: 13, fontWeight: 600 }}>{tx.label}</strong>
              <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
                {formatTime(tx.timestamp)} &middot; {shortHash(tx.hash)}
              </div>
            </div>
            <span className={`status status-${tx.status}`}>{tx.status}</span>
          </div>
        ))
      )}
    </section>
  );
}
