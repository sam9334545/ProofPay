"use client";

import { SavedBargain } from "@/components/dashboard/live-bargain";
import { OrderInputFile } from "@/components/order-input-file";
import { OrderThread } from "@/components/order-thread";
import { useState } from "react";
import { AnchorButton } from "@/components/anchor-button";
import { ShareReceipt } from "@/components/share-receipt";
import { Log } from "@/components/vendor/order-card";
import { categoryLabel } from "@/lib/agents";
import { amountText, ago, api, promiseLine, STATUS_TONE, timeLeft, type T } from "@/lib/market-client";
import { useT } from "@/lib/i18n";
import { STATUS_LABEL, type Order } from "@/lib/market";

function ownerNext(o: Order, now: number, t: T): string {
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
      return `${t("Delivered. Look it over, then release the payment or send it back with a reason.")} ${promiseLine(o, now, "owner", t)}`;
    case "REJECTED":
      return `You sent it back. ${o.vendorName} has ${timeLeft((o.deliverBy ?? now) - now)} to fix it.`;
    case "DISPUTED":
      return `Escalated to Negotiation Court (${o.dispute?.stage ?? "RAISED"}). Review objective checks and settle the split payout.`;
    case "SPLIT_SETTLED":
      return `Court split settled: ${amountText(o.dispute?.vendorPayout ?? 0)} paid to ${o.vendorName}, ${amountText(o.dispute?.ownerRefund ?? 0)} returned to ${o.agentName}.`;
    case "RELEASED":
      return o.autoReleased ? t("Paid {amount} to {vendor} automatically, because the review time ended with no objection.", { amount: amountText(o.amount), vendor: o.vendorName }) : `Paid ${amountText(o.amount)} to ${o.vendorName}.`;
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
  const t = useT();
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [claim, setClaim] = useState("");
  const [splitPct, setSplitPct] = useState(order.dispute?.ruleEvaluation.suggestedVendorPct ?? 50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revertCheck, setRevertCheck] = useState<{ executed: boolean; ok?: boolean; errorName?: string; reason?: string; network?: string } | null>(null);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action, ...extra } });
    setBusy(false);
    if (r.ok) {
      onChange(r.data);
      setRejecting(false);
      setDisputing(false);
      setReason("");
      setClaim("");
      if (r.data.dispute) setSplitPct(r.data.dispute.ruleEvaluation.suggestedVendorPct);
    } else setError(r.error);
  };

  const checkOnChainRevert = async () => {
    setBusy(true);
    setRevertCheck(null);
    const r = await api<{ executed: boolean; ok?: boolean; errorName?: string; reason?: string; network?: string }>("/api/market/contracts", {
      body: { action: "simulate_revert", agentId: order.agentId, serviceId: order.serviceId, amount: order.amount, task: order.task },
    });
    setBusy(false);
    if (r.ok) setRevertCheck(r.data);
    else setError(r.error);
  };

  const retryAnchor = async () => {
    setBusy(true);
    await api(`/api/market/anchors/retry?orderId=${encodeURIComponent(order.id)}`, { body: {} });
    setBusy(false);
    const r = await api<{ order: Order }>(`/api/market/orders/${order.id}`);
    if (r.ok) onChange(r.data.order);
  };

  return (
    <li className={`sketch-card sketch-card-sm bg-paper-raised ${order.status === "SUBMITTED" ? "ring-2 ring-verified/50" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 text-left sm:p-5">
        <span>
          <span className="flex flex-wrap items-center gap-2 font-display text-lg font-semibold tracking-[-0.02em] text-ink">
            {order.serviceTitle}
            {order.demo && (
              <span className="border border-ink bg-paper px-1.5 py-0.5 font-mono text-[0.62rem] uppercase text-ink-soft">DEMO</span>
            )}
          </span>
          <span className="block text-sm text-ink-soft">
            {order.agentName} → {order.vendorName} · {ago(order.createdAt, now)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className="font-mono text-sm text-ink">{amountText(order.amount)}</span>
          <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${STATUS_TONE[order.status]}`}>{t(STATUS_LABEL[order.status])}</span>
        </span>
      </button>

      {open && (
        <div className="space-y-5 border-t-2 border-ink p-4 sm:p-5">
          {order.negotiation && <SavedBargain id={order.negotiation.id} />}
          <p className="border-l-4 border-verified bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{ownerNext(order, now, t)}</p>
          <p className="font-mono text-[0.72rem] text-ink-soft">
            {categoryLabel(order.category)} · asked for {order.criteria.format === "any" ? "any format" : order.criteria.format.toUpperCase()}
            {order.criteria.minChars ? `, at least ${order.criteria.minChars} characters` : ""} · “{order.task}”
          </p>

          {(order.verdict.aiAdvisory || order.intent || order.attestation || order.onChainEscrow) && (
            <div className="space-y-2 border-2 border-line bg-paper p-3 text-xs">
              {order.verdict.aiAdvisory && (
                <p className="text-ink">
                  <span className="mr-2 border border-ink px-1.5 py-0.5 font-mono text-[0.65rem] uppercase">
                    AI Advisory · {order.verdict.aiAdvisory.drift} ({order.verdict.aiAdvisory.source})
                  </span>
                  {order.verdict.aiAdvisory.why}{" "}
                  <span className="text-ink-soft">(AI advises; deterministic Guardian code decides.)</span>
                </p>
              )}
              {order.intent && (
                <p className="font-mono text-[0.68rem] text-ink-soft">
                  Agent PurchaseIntent signed by {order.intent.agentWallet.slice(0, 10)}… · nonce {order.intent.nonce.slice(0, 10)}…
                  {order.attestation ? ` · Guardian Attestation (${order.attestation.signer.slice(0, 10)}…)` : ""}
                </p>
              )}
              {order.onChainEscrow && (
                <p className="font-mono text-[0.68rem] text-verified">
                  REAL ON-CHAIN ({order.onChainEscrow.network}): {order.onChainEscrow.status}
                  {order.onChainEscrow.tx ? ` · tx ${order.onChainEscrow.tx.slice(0, 14)}…` : ""}
                </p>
              )}
            </div>
          )}

          {order.status === "BLOCKED" && (
            <div className="space-y-2 border-2 border-dashed border-blocked p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[0.7rem] text-blocked uppercase">Contract enforcement check</span>
                <button type="button" disabled={busy} onClick={() => void checkOnChainRevert()} className="border-2 border-ink bg-paper-raised px-3 py-1 text-xs font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-50">
                  {busy ? "Checking EVM…" : "Verify real EVM revert"}
                </button>
              </div>
              {revertCheck && (
                <p role="status" className={`text-xs ${revertCheck.executed && !revertCheck.ok ? "text-blocked" : "text-ink-soft"}`}>
                  {!revertCheck.executed
                    ? revertCheck.reason
                    : revertCheck.ok
                      ? `EVM call succeeded on ${revertCheck.network}.`
                      : `REAL EVM REVERT (${revertCheck.network}): ${revertCheck.errorName} — ${revertCheck.reason}`}
                </p>
              )}
            </div>
          )}

          <OrderInputFile order={order} who="owner" />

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
                <button type="button" disabled={busy} data-guide="order-fund" onClick={() => void act("fund", { confirm: order.verdict.decision === "REVIEW" })} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                  {order.verdict.decision === "REVIEW" ? "Approve, lock" : "Lock"} {amountText(order.amount)} and send
                </button>
                <button type="button" disabled={busy} onClick={() => void act("cancel")} className="px-3 text-sm text-ink-soft underline">
                  Cancel
                </button>
              </>
            )}
            {order.status === "PENDING" && (
              <button type="button" disabled={busy} onClick={() => void act("cancel", { reason: "Cancelled by the owner." })} className="border-2 border-line-strong px-4 py-2 text-sm font-medium text-ink-soft hover:border-blocked hover:text-blocked">
                {t("Cancel and get a refund")}
              </button>
            )}
            {order.status === "SUBMITTED" && (
              <>
                <button type="button" disabled={busy} data-guide="order-release" onClick={() => void act("release")} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                  {t("Release {amount} to {vendor}", { amount: amountText(order.amount), vendor: order.vendorName })}
                </button>
                <button type="button" onClick={() => setRejecting((v) => !v)} className="border-2 border-ink bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink hover:bg-paper">
                  {order.revisions < 1 ? t("Send it back") : t("Reject and refund")}
                </button>
              </>
            )}
            {["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED"].includes(order.status) && (
              <button
                type="button"
                onClick={() => setDisputing((v) => !v)}
                className="border-2 border-review bg-paper-raised px-4 py-2.5 text-sm font-medium text-review hover:bg-paper"
              >
                {t("Open Dispute Court")}
              </button>
            )}
          </div>

          {disputing && ["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED"].includes(order.status) && (
            <div className="space-y-3 border-2 border-review bg-paper p-3">
              <p className="font-mono text-[0.7rem] text-review uppercase">Escalate to Negotiation Court</p>
              <input
                className="w-full border-2 border-ink bg-paper-raised px-3 py-2 text-sm"
                value={claim}
                onChange={(e) => setClaim(e.target.value)}
                placeholder="Describe partial delivery, quality gap, or missed milestone"
                maxLength={250}
              />
              <label className="block text-xs font-medium text-ink">
                Proposed payout to vendor: <strong>{splitPct}%</strong> ({amountText(Math.round(((order.amount * splitPct) / 100) * 100) / 100)} to vendor / {amountText(Math.round((order.amount - (order.amount * splitPct) / 100) * 100) / 100)} refund)
                <input type="range" min={0} max={100} step={5} value={splitPct} onChange={(e) => setSplitPct(Number(e.target.value))} className="mt-1 w-full" />
              </label>
              <button
                type="button"
                disabled={busy || !claim.trim()}
                onClick={() => void act("dispute", { reason: claim, vendorPct: splitPct })}
                className="border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-40"
              >
                Freeze escrow &amp; open court
              </button>
            </div>
          )}

          {(order.status === "DISPUTED" || order.status === "SPLIT_SETTLED") && order.dispute && (
            <section className="space-y-3 border-2 border-review bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[0.72rem] text-review uppercase">Negotiation Court · {order.dispute.stage}</h3>
                <span className="border border-ink px-2 py-0.5 font-mono text-[0.65rem] uppercase">{order.dispute.ruleEvaluation.outcome}</span>
              </div>
              <p className="text-sm text-ink">
                <strong>Claim:</strong> {order.dispute.claim} (proposed {order.dispute.proposedVendorPct}% vendor)
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-ink-soft">
                {order.dispute.ruleEvaluation.reasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
              {order.dispute.sellerResponse && (
                <p className="border-l-2 border-ink pl-3 text-xs text-ink">
                  <strong>Vendor response:</strong> &ldquo;{order.dispute.sellerResponse}&rdquo; (counter: {order.dispute.sellerProposedVendorPct}%)
                </p>
              )}
              {order.status === "DISPUTED" ? (
                (() => {
                  const deadline = order.dispute.responseDeadline ?? order.dispute.openedAt + 48 * 3_600_000;
                  const canSettle = order.dispute.stage === "SELLER_RESPONDED" || now >= deadline;
                  const buyerPct = order.dispute.buyerProposedVendorPct ?? order.dispute.proposedVendorPct;
                  const isMutual =
                    order.dispute.stage === "SELLER_RESPONDED" &&
                    order.dispute.sellerProposedVendorPct !== undefined &&
                    buyerPct === order.dispute.sellerProposedVendorPct;
                  const settlePct = isMutual ? buyerPct : order.dispute.ruleEvaluation.suggestedVendorPct;
                  const authority = isMutual ? "mutual" : "rule";
                  return (
                    <div className="space-y-2 border-t border-line pt-3">
                      {!canSettle ? (
                        <p className="border border-review bg-paper-raised px-3 py-2 text-xs text-ink">
                          Waiting for vendor response in Negotiation Court (or response window expiry at {new Date(deadline).toISOString().slice(0, 16).replace("T", " ")} UTC). Buyer cannot settle unilaterally before then.
                        </p>
                      ) : (
                        <>
                          <p className="text-xs text-ink">
                            <strong>Settlement authority:</strong>{" "}
                            {isMutual
                              ? `Mutual agreement — both sides proposed ${settlePct}% vendor payout.`
                              : `Deterministic rule evaluation — proposals did not match (or window elapsed), settling at ${settlePct}% vendor / ${100 - settlePct}% refund.`}
                          </p>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void act("dispute_resolve", {})}
                            className="border-2 border-ink bg-verified px-4 py-2 text-xs font-medium text-paper hover:brightness-95 disabled:opacity-50"
                          >
                            Settle via {authority} ({settlePct}% vendor / {100 - settlePct}% refund)
                          </button>
                        </>
                      )}
                    </div>
                  );
                })()
              ) : (
                <p className="font-mono text-xs text-verified">
                  Settled via {order.dispute.resolvedBy ?? "rule"} ({order.dispute.vendorBps ? order.dispute.vendorBps / 100 : 0}%): {amountText(order.dispute.vendorPayout ?? 0)} paid · {amountText(order.dispute.ownerRefund ?? 0)} refunded.
                </p>
              )}
            </section>
          )}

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
          <OrderThread order={order} who="owner" now={now} onSent={onChange} />
          <Log id={order.id} now={now} />
          {order.anchorStatus && (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-line bg-paper px-3 py-2 font-mono text-[0.7rem] text-ink-soft">
              <span>
                Auto-anchor ({order.anchorStatus.lastMilestone ?? "MILESTONE"}):{" "}
                <strong className={order.anchorStatus.state === "VERIFIED" ? "text-verified" : order.anchorStatus.state === "FAILED" ? "text-review" : "text-ink"}>
                  {order.anchorStatus.state}
                </strong>
                {order.anchorStatus.lastError ? ` · ${order.anchorStatus.lastError}` : ""}
              </span>
              {order.anchorStatus.state === "FAILED" && (
                <button type="button" disabled={busy} onClick={() => void retryAnchor()} className="underline text-ink">
                  Retry auto-anchor
                </button>
              )}
            </div>
          )}
          {(order.status === "RELEASED" || order.status === "SPLIT_SETTLED") && (
            <a href={`/api/market/orders/${order.id}/invoice`} target="_blank" rel="noreferrer" className="inline-block border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-paper">
              {t("GST invoice")}
            </a>
          )}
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
