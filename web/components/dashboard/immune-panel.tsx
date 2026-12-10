"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/market-client";
import type { ImmuneAlert } from "@/lib/advanced-features";

type ImmuneReport = {
  simulated: true;
  label: "SIMULATED";
  note: string;
  asOf: number;
  totalBlockedAttempts: number;
  alerts: ImmuneAlert[];
};

const SEV_STYLE: Record<ImmuneAlert["severity"], string> = {
  LOW: "border-ink text-ink",
  MEDIUM: "border-review text-review",
  HIGH: "border-blocked text-blocked",
  CRITICAL: "border-blocked bg-blocked text-paper",
};

/**
 * Digital Immune System (SIMULATED): rule-based anomaly signals & blast radius from real Guardian/order events.
 * Advisory only — never overrides or replaces Guardian rules.
 */
export function ImmunePanel({ refreshKey, onRevoke, onKillSwitch }: { refreshKey: number; onRevoke: (id: string) => Promise<void>; onKillSwitch: () => void }) {
  const [data, setData] = useState<ImmuneReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void api<ImmuneReport>("/api/market/immune").then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  if (error) return <p role="alert" className="border-2 border-blocked p-4 text-sm text-blocked">{error}</p>;
  if (!data) return <p className="text-sm text-ink-soft">Scanning audit history for anomaly signals…</p>;

  return (
    <section aria-label="Digital Immune System" className="space-y-4">
      <div className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">Digital Immune System</h2>
          <span className="border-2 border-ink px-2.5 py-0.5 font-mono text-[0.7rem] font-semibold uppercase">{data.label} · ADVISORY ONLY</span>
        </div>
        <p className="mt-1 text-sm text-ink-soft">{data.note}</p>
        <p className="mt-2 font-mono text-xs text-ink">
          Total blocked attempts observed: <strong>{data.totalBlockedAttempts}</strong> · Flagged agents: <strong>{data.alerts.length}</strong>
        </p>
      </div>

      {data.alerts.length === 0 ? (
        <div className="border-2 border-dashed border-line-strong p-6 text-center text-sm text-ink-soft">
          No anomalous probing, velocity bursts, or blocked attempts detected across your agents.
        </div>
      ) : (
        <ul className="space-y-3">
          {data.alerts.map((a) => (
            <li key={a.agentId} className="sketch-card sketch-card-sm bg-paper-raised p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-lg font-semibold text-ink">{a.agentName}</h3>
                  <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${SEV_STYLE[a.severity]}`}>
                    {a.severity} · score {a.score}/100
                  </span>
                </div>
                <span className="font-mono text-xs text-ink-soft">Recommended: {a.recommendedAction}</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
                {a.signals.map((sig) => <li key={sig}>{sig}</li>)}
              </ul>
              <p className="mt-2 font-mono text-xs text-ink-soft">
                Blast radius: {a.blastRadius.descendantIds.length} descendant(s) · {a.blastRadius.openEscrowOrderIds.length} open escrow(s)
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void onRevoke(a.agentId)} className="border-2 border-blocked px-3 py-1.5 text-xs font-medium text-blocked hover:bg-blocked hover:text-paper">
                  Revoke {a.agentName}
                </button>
                {a.recommendedAction === "KILL_SWITCH" && (
                  <button type="button" onClick={onKillSwitch} className="border-2 border-blocked bg-blocked px-3 py-1.5 text-xs font-medium text-paper">
                    Open Emergency Kill Switch
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
