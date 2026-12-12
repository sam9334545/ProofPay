import { CURRENCY, money } from "@/lib/agents";
import { STATUTORY_DAYS, releaseDeadline, type Order, type OrderStatus } from "@/lib/market";
import { plain, type Vars } from "@/lib/i18n";

/** A translate function: useT() on screen, or `plain` (English) anywhere else. */
export type T = (en: string, vars?: Vars) => string;

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

/** Small fetch wrapper for the marketplace API. Always resolves; never throws. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const r = await fetch(path, {
      method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
      headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    // Seed data is tagged [DEMO] in storage; the screens show the plain names.
    const data = (await r
      .text()
      .then((body) => JSON.parse(body.replace(/\[DEMO\] | \[DEMO\]/g, "")))
      .catch(() => ({}))) as T & { error?: string };
    if (!r.ok) return { ok: false, error: data.error ?? "Something went wrong. Please try again.", status: r.status };
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Could not reach the server. Check your connection.", status: 0 };
  }
}

export const amountText = (n: number) => `${money(n)} ${CURRENCY}`;

export function timeLeft(ms: number) {
  if (ms <= 0) return "now";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)} days`;
}

export const ago = (then: number, now: number) => {
  const s = Math.max(0, Math.floor((now - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)} days ago`;
};

export const STATUS_TONE: Record<OrderStatus, string> = {
  BLOCKED: "border-blocked text-blocked",
  PROPOSED: "border-review text-review",
  PENDING: "border-review text-review",
  ACCEPTED: "border-ink text-ink",
  SUBMITTED: "border-authority text-authority",
  REJECTED: "border-blocked text-blocked",
  DISPUTED: "border-review text-review",
  SPLIT_SETTLED: "border-verified text-verified",
  RELEASED: "border-verified text-verified",
  DECLINED: "border-line-strong text-ink-soft",
  CANCELLED: "border-line-strong text-ink-soft",
  EXPIRED: "border-line-strong text-ink-soft",
  REFUNDED: "border-line-strong text-ink-soft",
};

/**
 * The payment promise, in words, for either side. The money is already in escrow, and a silent owner cannot hold it back
 * for longer than the review window (the law allows suppliers up to 15 days, or 45 with a written agreement).
 */
export function promiseLine(o: Order, now: number, side: "owner" | "vendor", t: T = plain): string {
  const due = releaseDeadline(o);
  if (due === null) return "";
  const left = due - now;
  const passed = !o.deliverable || o.deliverable.checks.every((c) => c.ok);
  const v = { amount: amountText(o.amount), left: timeLeft(left) };
  if (left > 0) {
    if (side === "vendor") {
      return passed
        ? t("{amount} stays locked in escrow. The owner has {left} to release it or send it back with a reason. If they stay silent, it is released to you automatically.", v)
        : t("{amount} stays locked in escrow. The owner has {left} to release it or send it back with a reason. If they stay silent, and the delivery checks failed, it waits for the owner or Court.", v);
    }
    return passed
      ? t("You have {left} to release or send it back. If you stay silent the payment is released to the vendor automatically.", v)
      : t("You have {left} to release or send it back. The delivery checks failed, so nothing is paid automatically.", v);
  }
  return o.releaseHeld
    ? t("The review time ended, but the delivery checks failed, so the money stays in escrow until the owner or Court decides.")
    : t("The review time has ended. The payment is being released.");
}

export const statutoryNote = (t: T = plain) =>
  t("Indian law (MSMED Act s.15) expects micro and small suppliers to be paid within {days} days, or {agreed} with a written agreement. This promise is much shorter. Information, not legal advice.", {
    days: STATUTORY_DAYS.noAgreement,
    agreed: STATUTORY_DAYS.withAgreement,
  });

/** The one-line "what happens next", from the vendor's point of view. */
export function vendorNext(o: Order, now: number, t: T = plain): string {
  switch (o.status) {
    case "PENDING":
      return `The buyer's money is locked in escrow. Accept to start, or decline and it goes back. Answer within ${timeLeft((o.acceptBy ?? now) - now)}.`;
    case "ACCEPTED":
      return `Do the work and deliver it within ${timeLeft((o.deliverBy ?? now) - now)}.`;
    case "SUBMITTED":
      return `${t("Delivered.")} ${promiseLine(o, now, "vendor", t)}`;
    case "REJECTED":
      return `The owner sent it back: "${o.reason ?? ""}". You can fix it and deliver once more within ${timeLeft((o.deliverBy ?? now) - now)}.`;
    case "DISPUTED":
      return `Escalated to Negotiation Court (${o.dispute?.stage ?? "RAISED"}). Respond with evidence or proposed split %.`;
    case "SPLIT_SETTLED":
      return `Settled in Negotiation Court: ${amountText(o.dispute?.vendorPayout ?? 0)} paid to you (${Math.round((o.dispute?.vendorBps ?? 0) / 100)}% split).`;
    case "RELEASED":
      return o.autoReleased ? t("Paid automatically. The review time ended with no objection, so {amount} is yours.", { amount: amountText(o.amount) }) : `Paid. ${amountText(o.amount)} is yours.`;
    case "DECLINED":
      return `Declined${o.reason ? `: ${o.reason}` : ""}. The buyer was refunded.`;
    case "CANCELLED":
      return "The buyer cancelled before you started. Nothing owed.";
    case "EXPIRED":
      return "Time ran out, so the buyer was refunded.";
    case "REFUNDED":
      return `The owner rejected the second delivery${o.reason ? `: ${o.reason}` : ""}. The buyer was refunded.`;
    default:
      return "";
  }
}
