"use client";

import { useCallback, useEffect, useState } from "react";
import { amountText, api, timeLeft } from "@/lib/market-client";
import type { Thread } from "@/lib/negotiate";

type Item = { id: string; status: string; expiresAt: number; task: string; thread?: Thread };

/** Offers a buyer's agent made that this vendor's own agent held back for a human decision. */
export function NegotiationInbox() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const r = await api<{ negotiations: Item[] }>("/api/market/negotiations");
    if (r.ok) setItems(r.data.negotiations.filter((n) => n.thread?.state === "ESCALATED" && n.status === "ESCALATED"));
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = window.setInterval(load, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);

  const decide = async (id: string, action: "approve" | "decline") => {
    setBusy(id);
    await api(`/api/market/negotiations/${id}`, { body: { action } });
    setBusy("");
    load();
  };

  if (items.length === 0) return null;
  return (
    <section aria-label="Offers waiting for you" className="border-2 border-review bg-paper-raised p-4">
      <h2 className="font-display text-lg font-semibold text-ink">Offers waiting for your approval</h2>
      <ul className="mt-3 space-y-3">
        {items.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
            <div className="text-sm text-ink">
              <strong>{amountText(n.thread!.price ?? 0)}</strong> for “{n.thread!.title}” (you asked {amountText(n.thread!.ask)}).
              <span className="ml-2 text-ink-soft">Buyer&apos;s task: {n.task} · {timeLeft(n.expiresAt - now)} left</span>
              {n.thread!.answers?.filter((a) => a.a).map((a) => (
                <span key={a.q} className="mt-1 block text-ink-soft">
                  {a.q} <strong className="text-ink">{a.a}</strong>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy === n.id} onClick={() => decide(n.id, "approve")} className="border-2 border-ink bg-verified px-4 py-2 text-sm font-medium text-paper disabled:opacity-50">
                Approve
              </button>
              <button type="button" disabled={busy === n.id} onClick={() => decide(n.id, "decline")} className="border-2 border-ink px-4 py-2 text-sm font-medium text-ink hover:bg-paper disabled:opacity-50">
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
