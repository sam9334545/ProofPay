"use client";

import { useEffect, useState } from "react";
import { categoryLabel } from "@/lib/agents";
import { AnchorButton } from "@/components/anchor-button";
import { ShareReceipt } from "@/components/share-receipt";
import { api, amountText, ago, STATUS_TONE, statutoryNote, vendorNext } from "@/lib/market-client";
import { useT } from "@/lib/i18n";
import { OrderInputFile } from "@/components/order-input-file";
import { OrderThread } from "@/components/order-thread";
import { STATUS_LABEL, type EventRec, type Order } from "@/lib/market";

const REASONS = ["Too busy right now", "I cannot do this job", "The price is too low", "The request is unclear"];
const MAX_CHARS = 200_000;
const field =
  "w-full border-2 border-ink bg-paper-raised px-3 py-2 text-sm text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

const EVENT_TEXT: Record<string, string> = {
  GUARDIAN_DECISION: "Guardian checked the purchase",
  ESCROW_FUNDED: "Owner locked the money in escrow",
  VENDOR_ACCEPTED: "Vendor accepted",
  DELIVERED: "Vendor delivered",
  DELIVERY_REJECTED: "Owner sent the delivery back",
  DISPUTE_RAISED: "Escalated to Negotiation Court",
  DISPUTE_RESPONSE: "Vendor submitted court response",
  DISPUTE_SETTLED: "Negotiation Court split payout settled",
  PAYMENT_RELEASED: "Payment released",
  REFUNDED: "Money returned to the owner",
  EXPIRED_REFUNDED: "Time ran out, money returned",
  CANCELLED: "Cancelled",
};

export function Log({ id, now }: { id: string; now: number }) {
  const t = useT();
  const [data, setData] = useState<{ events: EventRec[]; chainOk: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void api<{ events: EventRec[]; chainOk: boolean }>(`/api/market/orders/${id}`).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [id]);
  if (!data) return <p className="text-xs text-ink-soft">Loading the activity log…</p>;
  return (
    <div>
      <p className="font-mono text-[0.7rem] text-ink-soft uppercase">
        Activity log ·{" "}
        <span className={data.chainOk ? "text-verified" : "text-blocked"}>{data.chainOk ? "chain verified ✓" : "chain broken ✗"}</span>
      </p>
      <ol className="mt-2 space-y-1.5 border-l-2 border-ink pl-4 text-sm">
        {data.events.map((e) => (
          <li key={e.seq} className="flex flex-wrap justify-between gap-x-4">
            <span className="text-ink">{e.type === "PAYMENT_RELEASED" && e.payload.auto ? t("Payment released automatically (review time ended)") : (EVENT_TEXT[e.type] ?? e.type)}</span>
            <span className="font-mono text-[0.68rem] text-ink-soft">
              {ago(e.at, now)} · #{e.hash.slice(0, 8)}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[0.7rem] text-ink-soft">Each line is linked to the one before it, so changing history would break the chain.</p>
    </div>
  );
}

function DeliverForm({ order, onDone }: { order: Order; onDone: (o: Order) => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const [name, setName] = useState("delivery.txt");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_CHARS) return setError("That file is over 200 KB. Please send a smaller one for this demo.");
    setName(file.name);
    setText(await file.text());
    setError("");
  };

  const send = async () => {
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action: "submit", name, text } });
    setBusy(false);
    if (r.ok) onDone(r.data);
    else setError(r.error);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-ink">{t("Deliver your work")}</p>
      <label className="block text-sm text-ink-soft">
        Upload a file (.txt, .csv, .json, .md, up to 200 KB)
        <input type="file" accept=".txt,.csv,.json,.md,text/plain,text/csv,application/json" onChange={(e) => void pick(e.target.files?.[0])} className="mt-1 block w-full text-sm" />
      </label>
      <label className="block text-sm text-ink-soft">
        …or paste it here
        <textarea className={`${field} mt-1 min-h-28 font-mono`} value={text} onChange={(e) => setText(e.target.value)} placeholder={order.criteria.format === "csv" ? "id,name,status\n1,Alice,clean" : "Your finished work"} maxLength={MAX_CHARS} />
      </label>
      <p className="font-mono text-[0.7rem] text-ink-soft">
        The owner asked for: {order.criteria.format === "any" ? "any format" : order.criteria.format.toUpperCase()}
        {order.criteria.minChars ? `, at least ${order.criteria.minChars} characters` : ""}
      </p>
      {error && (
        <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">
          {error}
        </p>
      )}
      <button type="button" onClick={send} disabled={busy || !text.trim()} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-authority disabled:opacity-40">
        {busy ? "…" : t("Send delivery")}
      </button>
    </div>
  );
}

export function OrderCard({ order, now, open, onToggle, onChange }: { order: Order; now: number; open: boolean; onToggle: () => void; onChange: (o: Order) => void }) {
  const t = useT();
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [counterPct, setCounterPct] = useState(order.dispute?.ruleEvaluation.suggestedVendorPct ?? 100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action, ...extra } });
    setBusy(false);
    if (r.ok) {
      onChange(r.data);
      setReasonOpen(false);
      setReason("");
    } else setError(r.error);
  };

  const canDecline = ["PENDING", "ACCEPTED", "REJECTED"].includes(order.status);

  return (
    <li className={`sketch-card sketch-card-sm bg-paper-raised ${order.status === "PENDING" ? "ring-2 ring-review/40" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 text-left sm:p-5">
        <span>
          <span className="flex flex-wrap items-center gap-2 font-display text-lg font-semibold tracking-[-0.02em] text-ink">
            {order.serviceTitle}
            {order.demo && (
              <span className="border border-ink bg-paper px-1.5 py-0.5 font-mono text-[0.62rem] uppercase text-ink-soft">DEMO</span>
            )}
          </span>
          <span className="block text-sm text-ink-soft">
            {order.ownerOrg} · via {order.agentName} · {ago(order.createdAt, now)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className="font-mono text-sm text-ink">{amountText(order.amount)}</span>
          <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${STATUS_TONE[order.status]}`}>{t(STATUS_LABEL[order.status])}</span>
        </span>
      </button>

      {open && (
        <div className="space-y-5 border-t-2 border-ink p-4 sm:p-5">
          <p className="border-l-4 border-verified bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{vendorNext(order, now, t)}</p>
          {order.status === "SUBMITTED" && <p className="-mt-3 text-[0.7rem] text-ink-soft">{statutoryNote(t)}</p>}

          <section>
            <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">What the buyer wants</h3>
            <p className="mt-1 text-sm text-ink">{order.task}</p>
            <p className="mt-1 font-mono text-[0.72rem] text-ink-soft">
              {categoryLabel(order.category)} · format {order.criteria.format} · min {order.criteria.minChars} characters
              {order.criteria.notes ? ` · note: ${order.criteria.notes}` : ""}
            </p>
          </section>

          <OrderInputFile order={order} who="vendor" />
          <OrderThread order={order} who="vendor" now={now} onSent={onChange} />

          <section className="border-2 border-ink p-3">
            <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">Why you can trust this buyer</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {order.verdict.checks.map((c) => (
                <li key={c.id} className="flex gap-2">
                  <span className={c.ok ? "text-verified" : "text-blocked"} aria-hidden="true">
                    {c.ok ? "✓" : "✗"}
                  </span>
                  <span className="text-ink">{c.label}</span>
                </li>
              ))}
              <li className="flex gap-2">
                <span className="text-verified" aria-hidden="true">✓</span>
                <span className="text-ink">{amountText(order.amount)} is locked in escrow for this job</span>
              </li>
            </ul>
            <p className="mt-3 text-sm text-ink">
              {order.mandate.signer ? (
                <>
                  <span className="text-verified" aria-hidden="true">✓ </span>
                  Signed by the owner&apos;s wallet <span className="font-mono text-xs">{order.mandate.signer.slice(0, 8)}…{order.mandate.signer.slice(-6)}</span>
                </>
              ) : (
                <span className="text-review">This request has no wallet signature (it is from before signing existed).</span>
              )}
            </p>
            <p className="mt-2 font-mono text-[0.68rem] text-ink-soft">
              Authority fingerprint #{order.mandate.hash.slice(0, 12)} · the agent may only buy {categoryLabel(order.mandate.category)} until {new Date(order.mandate.expiresAt).toLocaleDateString()}.
              The fingerprint shows the owner&apos;s limits were not changed after signing. It does not prove who the owner is in real life.
            </p>
          </section>

          {order.status === "PENDING" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={busy} onClick={() => void act("accept")} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                  {t("Accept")}
                </button>
                <button type="button" onClick={() => setReasonOpen((v) => !v)} className="border-2 border-ink bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink hover:bg-paper">
                  {t("Decline")}
                </button>
              </div>
            </div>
          )}

          {(order.status === "ACCEPTED" || order.status === "REJECTED") && <DeliverForm order={order} onDone={onChange} />}
          {canDecline && order.status !== "PENDING" && (
            <button type="button" onClick={() => setReasonOpen((v) => !v)} className="text-sm text-ink-soft underline">
              I cannot deliver this
            </button>
          )}

          {reasonOpen && canDecline && (
            <div className="space-y-3 border-2 border-dashed border-line-strong p-3">
              <p className="text-sm font-medium text-ink">Why? The buyer is refunded and sees this.</p>
              <div className="flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button key={r} type="button" onClick={() => setReason(r)} className={`border-2 px-3 py-1.5 text-xs ${reason === r ? "border-ink bg-ink text-paper" : "border-line-strong text-ink hover:border-ink"}`}>
                    {r}
                  </button>
                ))}
              </div>
              <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or write your own reason" maxLength={200} />
              <button type="button" disabled={busy || !reason.trim()} onClick={() => void act("decline", { reason })} className="border-2 border-blocked bg-blocked px-4 py-2 text-sm font-medium text-paper disabled:opacity-40">
                Decline and refund the buyer
              </button>
            </div>
          )}

          {order.status === "DISPUTED" && order.dispute && (
            <section className="space-y-3 border-2 border-review bg-paper p-3">
              <h3 className="font-mono text-[0.7rem] text-review uppercase">Negotiation Court · {order.dispute.stage}</h3>
              <p className="text-sm text-ink">
                <strong>Claim:</strong> {order.dispute.claim} (buyer proposed {order.dispute.proposedVendorPct}% vendor payout)
              </p>
              <p className="font-mono text-xs text-ink-soft">
                Rule check: {order.dispute.ruleEvaluation.outcome} · {order.dispute.ruleEvaluation.reasons.join(" ")}
              </p>
              {order.dispute.stage === "RAISED" ? (
                <div className="space-y-2 border-t border-line pt-2">
                  <input
                    className={field}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Your evidence / response for the Negotiation Court"
                    maxLength={250}
                  />
                  <label className="block text-xs text-ink">
                    Your counter-proposed vendor payout: <strong>{counterPct}%</strong> (proposing the same split as the buyer settles mutually; otherwise rule applies)
                    <input type="range" min={0} max={100} step={5} value={counterPct} onChange={(e) => setCounterPct(Number(e.target.value))} className="mt-1 w-full" />
                  </label>
                  <button
                    type="button"
                    disabled={busy || !reason.trim()}
                    onClick={() => void act("dispute_respond", { text: reason, vendorPct: counterPct })}
                    className="border-2 border-ink bg-ink px-4 py-2 text-xs font-medium text-paper disabled:opacity-40"
                  >
                    Submit vendor response (propose {counterPct}%)
                  </button>
                </div>
              ) : (
                order.dispute.sellerResponse && (
                  <p className="text-xs text-verified">
                    Your response submitted: &ldquo;{order.dispute.sellerResponse}&rdquo;
                  </p>
                )
              )}
            </section>
          )}

          {order.status === "SUBMITTED" && order.deliverable && (
            <section>
              <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">Your delivery</h3>
              <p className="mt-1 text-sm text-ink">
                {order.deliverable.name} · {order.deliverable.size} characters · #{order.deliverable.sha256.slice(0, 12)}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {order.deliverable.checks.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    <span className={c.ok ? "text-verified" : "text-blocked"} aria-hidden="true">{c.ok ? "✓" : "✗"}</span>
                    <span className="text-ink">{c.label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {error && (
            <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">
              {error}
            </p>
          )}

          <Log id={order.id} now={now} />
          {(order.status === "RELEASED" || order.status === "SPLIT_SETTLED") && (
            <a href={`/api/market/orders/${order.id}/invoice`} target="_blank" rel="noreferrer" className="inline-block border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-paper">
              {t("GST invoice")}
            </a>
          )}
          {order.fundedAt && <AnchorButton order={order} onChange={onChange} />}
          {order.fundedAt && <ShareReceipt orderId={order.id} token={order.shareToken} onChange={(t) => onChange({ ...order, shareToken: t ?? undefined })} />}
        </div>
      )}
    </li>
  );
}
