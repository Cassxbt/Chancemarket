import { formatPercent, shortHash } from "@/lib/format";
import type { MarketEvidence } from "@/lib/market-data";

interface EvidencePanelProps {
  evidence: MarketEvidence | null;
}

export function EvidencePanel({ evidence }: EvidencePanelProps) {
  if (!evidence) {
    return (
      <section className="panel" style={{ padding: 20, display: "grid", gap: 14 }}>
        <span style={{ fontWeight: 600, fontSize: 14, letterSpacing: "-0.01em" }}>AI Resolution</span>
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13, lineHeight: 1.7 }}>
          Resolution data appears after settlement is requested. The CRE workflow
          queries both Gemini and OpenAI via Confidential HTTP.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div className="kpi">
            <div className="kpi-label">Models</div>
            <div className="kpi-value" style={{ fontSize: 14 }}>Gemini + GPT-4o</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Method</div>
            <div className="kpi-value" style={{ fontSize: 14 }}>Confidential HTTP</div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" style={{ padding: 20, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontWeight: 600, fontSize: 14, letterSpacing: "-0.01em" }}>AI Resolution</span>
        <span className="status status-confirmed">Consensus</span>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <span className="badge">{formatPercent(evidence.confidence)} confidence</span>
        <span className="badge">{shortHash(evidence.sourceHash)}</span>
      </div>

      <div style={{
        padding: 12,
        borderRadius: 8,
        background: "rgba(255, 255, 255, 0.02)",
        border: "1px solid var(--border)",
      }}>
        <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>
          Response IDs
        </div>
        <code style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-secondary)", wordBreak: "break-all" }}>
          {evidence.evidenceUri}
        </code>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {evidence.models.map((model) => (
          <div className="kpi" key={model}>
            <div className="kpi-label">Model</div>
            <div className="kpi-value" style={{ fontSize: 14 }}>{model}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
