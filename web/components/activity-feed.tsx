"use client";

import { useEffect, useState } from "react";
import { amountText, ago, api } from "@/lib/market-client";
import type { ActivityItem } from "@/lib/market-ops";

type Role = "owner" | "vendor";

function describe(role: Role, i: ActivityItem): { text: string; tone: string } {
  const e = i.event;
  const who = i.counterparty;
  const amt = amountText(i.amount);
  const mine = (a: string, b: string) => (role === "owner" ? a : b);
  switch (e.type) {
    case "GUARDIAN_DECISION":
      return e.payload.decision === "BLOCK"
        ? { text: "The Guardian blocked this purchase. No money moved.", tone: "bg-blocked" }
        : { text: "The Guardian approved this purchase.", tone: "bg-verified" };
    case "AGENT_DECIDED":
      return { text: `Your agent chose ${who} by itself${e.payload.reason ? `: "${String(e.payload.reason)}"` : ""}`, tone: "bg-authority" };
    case "ESCROW_FUNDED":
      return { text: mine(`You locked ${amt} in escrow for ${who}`, `${who} locked ${amt} in escrow for you`), tone: "bg-review" };
    case "VENDOR_ACCEPTED":
      return { text: mine(`${who} accepted the request`, "You accepted the request"), tone: "bg-ink" };
    case "DELIVERED":
      return { text: mine(`${who} delivered the work`, "You delivered the work"), tone: "bg-authority" };
    case "DELIVERY_REJECTED":
      return { text: mine("You sent the delivery back", `${who} sent your delivery back`), tone: "bg-blocked" };
    case "DISPUTE_RAISED":
      return { text: "Order escalated to Negotiation Court.", tone: "bg-review" };
    case "DISPUTE_RESPONSE":
      return { text: mine(`${who} submitted court counter-evidence`, "You submitted court counter-evidence"), tone: "bg-authority" };
    case "DISPUTE_SETTLED":
      return { text: `Negotiation Court settled (${String(e.payload.vendorPayout ?? 0)} / ${String(e.payload.ownerRefund ?? 0)} refund).`, tone: "bg-verified" };
    case "MESSAGE_SENT":
      return { text: mine(e.actor === "owner" ? "You sent a message on the order" : `${who} sent a message on the order`, e.actor === "vendor" ? "You sent a message on the order" : `${who} sent a message on the order`), tone: "bg-authority" };
    case "PAYMENT_RELEASED":
      return { text: mine(`You paid ${amt} to ${who}`, `${who} paid you ${amt}`), tone: "bg-verified" };
    case "EXPIRED_REFUNDED":
      return { text: `Time ran out. ${amt} went back to the buyer.`, tone: "bg-line-strong" };
    case "REFUNDED":
      return { text: `${amt} went back to the buyer.`, tone: "bg-line-strong" };
    case "CANCELLED":
      return { text: "The order was cancelled.", tone: "bg-line-strong" };
    default:
      return { text: e.type, tone: "bg-line-strong" };
  }
}

/** One timeline of everything that happened across all of this person's orders. */
export function ActivityFeed({ role, now, limit, refreshKey, onOpen }: { role: Role; now: number; limit?: number; refreshKey?: number; onOpen?: (orderId: string) => void }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);

  useEffect(() => {
    let live = true;
    void api<{ items: ActivityItem[] }>("/api/market/activity").then((r) => live && r.ok && setItems(r.data.items));
    return () => {
      live = false;
    };
  }, [refreshKey]);

  if (!items) return <p className="text-sm text-ink-soft">Loading activity…</p>;
  const shown = limit ? items.slice(0, limit) : items;
  if (shown.length === 0) {
    return (
      <p className="border-2 border-dashed border-line-strong px-6 py-8 text-center text-sm text-ink-soft">
        Nothing has happened yet. Every purchase, delivery and payment will show up here as a timeline.
      </p>
    );
  }
  return (
    <ol className="space-y-3 border-l-[3px] border-ink pl-5">
      {shown.map((i) => {
        const d = describe(role, i);
        const inner = (
          <>
            <span aria-hidden="true" className={`absolute top-1.5 -left-[1.72rem] h-3 w-3 border-2 border-ink ${d.tone}`} />
            <span className="block text-sm text-ink">{d.text}</span>
            <span className="block font-mono text-[0.7rem] text-ink-soft">
              {i.orderTitle} · {ago(i.event.at, now)} · #{i.event.hash.slice(0, 8)}
            </span>
          </>
        );
        return (
          <li key={`${i.orderId}-${i.event.seq}`} className="relative">
            {onOpen ? (
              <button type="button" onClick={() => onOpen(i.orderId)} className="block w-full text-left hover:underline">
                {inner}
              </button>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ol>
  );
}
