"use client";

import { useState } from "react";
import { AnchorButton } from "@/components/anchor-button";
import { ShareReceipt } from "@/components/share-receipt";
import { Log } from "@/components/vendor/order-card";
import { categoryLabel } from "@/lib/agents";
import { amountText, ago, api, STATUS_TONE, timeLeft } from "@/lib/market-client";
import { STATUS_LABEL, type Order } from "@/lib/market";

function ownerNext(o: Order, now: number): string {
  switch (o.status) {
    case "BLOCKED":
      return `The Guardian stopped this before any money moved. ${o.verdict.reasons.join(" ")}`;
    case "PROPOSED":
      return "The Guardian approved it. Lock the money in escrow to send it to the vendor.";
    case "PENDING":
      return `Sent to ${o.vendorName}. They should answer within ${timeLeft((o.acceptBy ?? now) - now)}. You can cancel for a full refund until they accept.`;
    case "ACCEPTED":
      return `${o.vendorName} is working on it. Due in ${timeLeft((o.deliverBy ?? now) - now)}.`;
    case "SUBMITTED":
      return "Delivered. Look it over, then release the payment or send it back with a reason.";
    case "REJECTED":
      return `You sent it back. ${o.vendorName} has ${timeLeft((o.deliverBy ?? now) - now)} to fix it.`;
    case "RELEASED":
      return `Paid ${amountText(o.amount)} to ${o.vendorName}.`;
    case "DECLINED":
      return `${o.vendorName} declined${o.reason ? `: ${o.reason}` : ""}. ${amountText(o.amount)} went back to ${o.agentName}'s budget.`;
    case "CANCELLED":
      return `Cancelled. Any locked money went back to ${o.agentName}'s budget.`;
    case "EXPIRED":
      return `Time ran out, so ${amountText(o.amount)} went back to ${o.agentName}'s budget.`;
    case "REFUNDED":
      return `You rejected the second delivery${o.reason ? `: ${o.reason}` : ""}. ${amountText(o.amount)} went back to ${o.agentName}'s budget.`;
  }
}

function download(o: Order) {
  if (!o.deliverable) return;
  const url = URL.createObjectURL(new Blob([o.deliverable.text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = o.deliverable.name.replace(/[^\w.-]/g, "_");
  a.click();
  URL.revokeObjectURL(url);
}

function Card({ order, now, open, onToggle, onChange }: { order: Order; now: number; open: boolean; onToggle: () => void; onChange: (o: Order) => void }) {
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action, ...extra } });
    setBusy(false);
    if (r.ok) {
      onChange(r.data);
      setRejecting(false);
      setReason("");
    } else setError(r.error);
  };

  return (
    <li className={`sketch-card sketch-card-sm bg-paper-raised ${order.status === "SUBMITTED" ? "ring-2 ring-verified/50" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 text-left sm:p-5">
        <span>
          <span className="block font-display text-lg font-semibold tracking-[-0.02em] text-ink">{order.serviceTitle}</span>
          <span className="block text-sm text-ink-soft">
            {order.agentName} → {order.vendorName} · {ago(order.createdAt, now)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className="font-mono text-sm text-ink">{amountText(order.amount)}</span>
          <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${STATUS_TONE[order.status]}`}>{STATUS_LABEL[order.status]}</span>
        </span>
      </button>

      {open && (
        <div className="space-y-5 border-t-2 border-ink p-4 sm:p-5">
          <p className="border-l-4 border-verified bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{ownerNext(order, now)}</p>
          <p className="font-mono text-[0.72rem] text-ink-soft">
            {categoryLabel(order.category)} · asked for {order.criteria.format === "any" ? "any format" : order.criteria.format.toUpperCase()}
            {order.criteria.minChars ? `, at least ${order.criteria.minChars} characters` : ""} · “{order.task}”
          </p>

          {order.status === "SUBMITTED" && order.deliverable && (
            <section className="border-2 border-ink p-3">
              <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">What was delivered</h3>
              <p className="mt-1 text-sm text-ink">
                {order.deliverable.name} · {order.deliverable.size} characters · #{order.deliverable.sha256.slice(0, 12)}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {order.deliverable.checks.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    <span className={c.ok ? "text-verified" : "text-blocked"} aria-hidden="true">
                      {c.ok ? "✓" : "✗"}
                    </span>
                    <span className="text-ink">{c.label}</span>
                  </li>
                ))}
              </ul>
              <pre className="mt-3 max-h-48 overflow-auto border border-line bg-paper p-3 font-mono text-xs whitespace-pre-wrap text-ink">
                {order.deliverable.text.slice(0, 2000)}
                {order.deliverable.text.length > 2000 ? "\n…" : ""}
              </pre>
              <p className="mt-2 text-[0.7rem] text-ink-soft">The checks only look at format and size. They cannot tell whether the work is correct, so you decide.</p>
              <button type="button" onClick={() => download(order)} className="mt-2 text-sm text-ink underline">
                Download the file
              </button>
            </section>
          )}

          <div className="flex flex-wrap gap-3">
            {order.status === "PROPOSED" && (
              <>
                <button type="button" disabled={busy} onClick={() => void act("fund", { confirm: order.verdict.decision === "REVIEW" })} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                  {order.verdict.decision === "REVIEW" ? "Approve, lock" : "Lock"} {amountText(order.amount)} and send
                </button>
                <button type="button" disabled={busy} onClick={() => void act("cancel")} className="px-3 text-sm text-ink-soft underline">
                  Cancel
                </button>
              </>
            )}
            {order.status === "PENDING" && (
              <button type="button" disabled={busy} onClick={() => void act("cancel", { reason: "Cancelled by the owner." })} className="border-2 border-line-strong px-4 py-2 text-sm font-medium text-ink-soft hover:border-blocked hover:text-blocked">
                Cancel and get a refund
              </button>
            )}
            {order.status === "SUBMITTED" && (
              <>
                <button type="button" disabled={busy} onClick={() => void act("release")} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                  Release {amountText(order.amount)} to {order.vendorName}
                </button>
                <button type="button" onClick={() => setRejecting((v) => !v)} className="border-2 border-ink bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink hover:bg-paper">
                  {order.revisions < 1 ? "Send it back" : "Reject and refund"}
                </button>
              </>
            )}
          </div>

          {rejecting && order.status === "SUBMITTED" && (
            <div className="space-y-3 border-2 border-dashed border-line-strong p-3">
              <p className="text-sm font-medium text-ink">{order.revisions < 1 ? "Tell the vendor what to fix. They get one more try." : "This is their second try, so rejecting refunds you."}</p>
              <input className="w-full border-2 border-ink bg-paper-raised px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why?" maxLength={200} />
              <button type="button" disabled={busy || !reason.trim()} onClick={() => void act("reject", { reason })} className="border-2 border-blocked bg-blocked px-4 py-2 text-sm font-medium text-paper disabled:opacity-40">
                {order.revisions < 1 ? "Send back" : "Reject and refund"}
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">
              {error}
            </p>
          )}
          <Log id={order.id} now={now} />
          {order.fundedAt && <AnchorButton order={order} onChange={onChange} />}
          <ShareReceipt orderId={order.id} token={order.shareToken} onChange={(t) => onChange({ ...order, shareToken: t ?? undefined })} />
        </div>
      )}
    </li>
  );
}

export function OrdersPanel({ orders, now, openId, onOpen, onChange }: { orders: Order[]; now: number; openId: string | null; onOpen: (id: string | null) => void; onChange: (o: Order) => void }) {
  if (orders.length === 0) {
    return <p className="border-2 border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-soft">No orders yet. Open the Marketplace, pick a service and let your agent buy it.</p>;
  }
  return (
    <ul className="space-y-4">
      {orders.map((o) => (
        <Card key={o.id} order={o} now={now} open={openId === o.id} onToggle={() => onOpen(openId === o.id ? null : o.id)} onChange={onChange} />
      ))}
    </ul>
  );
}
