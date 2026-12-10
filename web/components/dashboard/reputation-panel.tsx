"use client";

import { useEffect, useState } from "react";
import { CURRENCY, money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { AgentReputationProfile, VendorReputationProfile } from "@/lib/reputation";

type ReputationResponse = {
  derivedFromRealEvents: true;
  note: string;
  agents: AgentReputationProfile[];
  vendors: VendorReputationProfile[];
};

/**
 * Contextual, per-skill reputation breakdown (SKILL §5 Feature 10).
 * Shows real verified deliveries, disputes, blocks, and settled volume weighted by counterparties.
 */
export function ReputationPanel({ refreshKey, onOpenOrder }: { refreshKey: number; onOpenOrder: (id: string) => void }) {
  const [data, setData] = useState<ReputationResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void api<ReputationResponse>("/api/market/reputation").then((r) => {
      if (!live) return;
      if (r.ok) {
        setData(r.data);
        setError("");
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  if (error) return <p role="alert" className="border-2 border-blocked p-4 text-sm text-blocked">{error}</p>;
  if (!data) return <p className="text-sm text-ink-soft">Calculating contextual per-category reputation…</p>;

  return (
    <section aria-label="Contextual agent reputation" className="space-y-6">
      <div className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">Contextual Agent &amp; Vendor Reputation</h2>
          <span className="border border-ink px-2 py-0.5 font-mono text-[0.65rem] uppercase">EVIDENCE-LINKED · PER SKILL</span>
        </div>
        <p className="mt-1 text-sm text-ink-soft">{data.note}</p>
      </div>

      <div className="space-y-3">
        <h3 className="font-mono text-xs text-ink-soft uppercase">Your Agents</h3>
        {data.agents.length === 0 ? (
          <p className="border-2 border-dashed border-line-strong p-5 text-sm text-ink-soft">No agents created yet.</p>
        ) : (
          <div className="space-y-3">
            {data.agents.map((a) => (
              <div key={a.agentId} className="sketch-card sketch-card-sm bg-paper-raised p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-lg font-semibold text-ink">{a.agentName}</p>
                    <p className="font-mono text-[0.68rem] text-ink-soft uppercase">
                      Status: {a.status} · Settled: {money(a.totalSettledVolume)} {CURRENCY} · {a.uniqueVendors} unique vendor{a.uniqueVendors === 1 ? "" : "s"}
                    </p>
                  </div>
                  {!a.hasHistory && <span className="border border-line px-2 py-0.5 font-mono text-[0.68rem] text-ink-soft uppercase">No history</span>}
                </div>

                {a.categories.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {a.categories.map((c) => (
                      <div key={c.category} className="border border-line bg-paper p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink">{c.label}</span>
                          <span className="font-mono text-verified">
                            {c.valueWeightedScore !== null ? `${c.valueWeightedScore}% settled` : "Open / Blocked"}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[0.68rem] text-ink-soft">
                          {c.verifiedDeliveries} verified · {c.blockedAttempts} blocked · {c.disputedOrders} disputed · {money(c.settledVolume)} {CURRENCY}
                        </p>
                        {c.evidenceOrderIds.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {c.evidenceOrderIds.slice(0, 4).map((oid) => (
                              <button key={oid} type="button" onClick={() => onOpenOrder(oid)} className="border border-line-strong px-1.5 py-0.5 font-mono text-[0.65rem] text-ink underline hover:border-ink">
                                {oid}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="font-mono text-xs text-ink-soft uppercase">Vendor Counterparty Reputation</h3>
        {data.vendors.length === 0 ? (
          <p className="border-2 border-dashed border-line-strong p-5 text-sm text-ink-soft">No settled vendor history recorded yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.vendors.map((v) => (
              <div key={v.vendor} className="sketch-card sketch-card-sm bg-paper-raised p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display text-base font-semibold text-ink">{v.vendorName}</p>
                  <span className="font-mono text-[0.68rem] text-ink-soft">
                    {money(v.totalSettledVolume)} {CURRENCY} · {v.uniqueBuyers} buyer{v.uniqueBuyers === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {v.categories.map((c) => (
                    <li key={c.category} className="flex flex-wrap justify-between gap-2 border-t border-line pt-1.5">
                      <span className="font-medium text-ink">{c.label}</span>
                      <span className="font-mono text-ink-soft">
                        {c.verifiedDeliveries} verified / {c.totalOrders} total · {c.disputedOrders} dispute{c.disputedOrders === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
