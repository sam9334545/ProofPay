"use client";

import { useEffect, useState } from "react";
import { amountText, api, ago } from "@/lib/market-client";
import { STATUS_LABEL, type OrderStatus } from "@/lib/market";

type Row = {
  orderId: string;
  at: number;
  vendorName: string;
  title: string;
  purpose: string;
  agentName: string;
  amount: number;
  asked: number;
  saved: number;
  negotiated: boolean;
  status: OrderStatus;
  trust: { paid: number; acceptancePct: number | null } | null;
  flags: string[];
};
type Review = { rows: Row[]; totals: { spent: number; saved: number; flagged: number; count: number }; asOf: number };

/** Every purchase in plain words: why it was made, what it cost, what was saved, and what deserves a second look. */
export function SpendReview({ now, refreshKey }: { now: number; refreshKey: number }) {
  const [data, setData] = useState<Review | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    api<Review>("/api/market/review").then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  if (failed) return <p className="text-sm text-blocked">Could not load the review. Try again in a moment.</p>;
  if (!data) return <p className="text-sm text-ink-soft">Loading…</p>;
  if (data.rows.length === 0) return <p className="max-w-xl text-sm text-ink-soft">Nothing to review yet. Each purchase your agents make will appear here with its reason, its price and anything unusual.</p>;

  return (
    <section aria-label="Spend review">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Spent", amountText(data.totals.spent)],
          ["Saved by negotiating", amountText(data.totals.saved)],
          ["Purchases", String(data.totals.count)],
          ["Worth a look", String(data.totals.flagged)],
        ].map(([k, v]) => (
          <div key={k} className="border-2 border-ink bg-paper-raised p-3">
            <p className="font-mono text-[0.65rem] text-ink-soft uppercase">{k}</p>
            <p className="font-display text-xl font-semibold text-ink">{v}</p>
          </div>
        ))}
      </div>
      <ul className="mt-5 space-y-3">
        {data.rows.map((r) => (
          <li key={r.orderId} className={`border-2 bg-paper-raised p-4 ${r.flags.length ? "border-review" : "border-ink"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium text-ink">
                {r.title} <span className="font-normal text-ink-soft">from {r.vendorName}</span>
              </p>
              <p className="font-mono text-sm text-ink">
                {amountText(r.amount)}
                {r.negotiated && r.saved > 0 && <span className="ml-2 text-verified">saved {amountText(r.saved)}</span>}
              </p>
            </div>
            <p className="mt-1 text-sm text-ink-soft">
              Why: {r.purpose} · {r.agentName} · {STATUS_LABEL[r.status]} · {ago(r.at, now)}
              {r.trust && ` · vendor: ${r.trust.paid} finished job${r.trust.paid === 1 ? "" : "s"}${r.trust.acceptancePct != null ? `, ${r.trust.acceptancePct}% accepted` : ""}`}
            </p>
            {r.flags.map((f) => (
              <p key={f} className="mt-2 text-sm text-ink">
                <span className="font-mono text-[0.7rem] text-review uppercase">Look · </span>
                {f}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
