"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Order } from "@/lib/market";
import type { Negotiation, Thread } from "@/lib/negotiate";

type Notice = { id: string; title: string; lines: string[] };

/** The talk behind an order, as this side is allowed to see it. */
async function talkFor(order: Order, side: "buyer" | "seller"): Promise<{ thread?: Thread; budget?: number }> {
  if (!order.negotiation) return {};
  if (side === "buyer") {
    const r = await api<Negotiation>(`/api/market/negotiations/${order.negotiation.id}`);
    return r.ok ? { thread: r.data.threads.find((t) => t.serviceId === r.data.chosen?.serviceId), budget: r.data.ceiling } : {};
  }
  const r = await api<{ negotiations: { id: string; thread?: Thread }[] }>("/api/market/negotiations");
  return r.ok ? { thread: r.data.negotiations.find((n) => n.id === order.negotiation!.id)?.thread } : {};
}

async function describe(o: Order, side: "buyer" | "seller", saidNo?: Order): Promise<Notice> {
  const { thread, budget } = await talkFor(o, side);
  const off = thread ? Math.max(0, thread.ask - o.amount) : 0;
  if (side === "seller")
    return {
      id: o.id,
      title: o.status === "ACCEPTED" ? "New order, your agent accepted it" : "New order received",
      lines: [`${o.ownerOrg}: ${o.task}`, `Worth ₹${money(o.amount)}, already held for you`, ...(off ? [`Your agent came down ₹${money(off)} from your asking price`] : [])],
    };
  return {
    id: o.id,
    title: "Your order has been placed",
    lines: [...(saidNo ? [`${saidNo.vendorName.replace("[DEMO] ", "")} said no, so your agent moved to the next seller`] : []), `${o.vendorName.replace("[DEMO] ", "")}: ${o.task}`, o.status === "ACCEPTED" ? "The seller's agent accepted it" : "Waiting for the seller to accept", `Spent ₹${money(o.amount)}${budget ? ` of your ₹${money(budget)}` : ""}`, ...(off ? [`You saved ₹${money(off)} by negotiating`] : []), "The money is held and paid only after delivery"],
  };
}

/** A small card on the right whenever a new order appears. Orders already there when the page opens stay quiet. */
export function OrderNotice({ orders, ready, side, onView }: { orders: Order[]; ready: boolean; side: "buyer" | "seller"; onView: (id: string) => void }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!ready) return;
    const before = seen.current;
    seen.current = new Set(orders.map((o) => o.id));
    if (!before) return;
    const fresh = orders.find((o) => !before.has(o.id) && (o.status === "PENDING" || o.status === "ACCEPTED"));
    if (fresh) {
      const saidNo = fresh.negotiation ? orders.find((o) => o.id !== fresh.id && o.status === "DECLINED" && o.negotiation?.id === fresh.negotiation!.id) : undefined;
      void describe(fresh, side, saidNo).then(setNotice);
    }
  }, [orders, ready, side]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 15_000);
    return () => window.clearTimeout(id);
  }, [notice]);

  if (!notice) return null;
  return (
    <aside role="status" className="fixed top-20 right-4 z-[60] w-[min(22rem,calc(100vw-2rem))] border-[3px] border-ink bg-paper-raised p-4 shadow-[6px_6px_0_0_var(--verified)]">
      <div className="flex items-start justify-between gap-3">
        <p className="font-display text-base font-semibold text-ink">✓ {notice.title}</p>
        <button type="button" aria-label="Close" onClick={() => setNotice(null)} className="text-ink-soft">✕</button>
      </div>
      <ul className="mt-2 space-y-1 text-sm text-ink">
        {notice.lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
      <button type="button" onClick={() => { onView(notice.id); setNotice(null); }} className="mt-3 border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper">
        View order
      </button>
    </aside>
  );
}
