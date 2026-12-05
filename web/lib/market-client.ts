import { CURRENCY, money } from "@/lib/agents";
import type { Order, OrderStatus } from "@/lib/market";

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
    const data = (await r.json().catch(() => ({}))) as T & { error?: string };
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

/** The one-line "what happens next", from the vendor's point of view. */
export function vendorNext(o: Order, now: number): string {
  switch (o.status) {
    case "PENDING":
      return `The buyer's money is locked in escrow. Accept to start, or decline and it goes back. Answer within ${timeLeft((o.acceptBy ?? now) - now)}.`;
    case "ACCEPTED":
      return `Do the work and deliver it within ${timeLeft((o.deliverBy ?? now) - now)}.`;
    case "SUBMITTED":
      return "Delivered. The owner will release your payment or send it back with a reason.";
    case "REJECTED":
      return `The owner sent it back: "${o.reason ?? ""}". You can fix it and deliver once more within ${timeLeft((o.deliverBy ?? now) - now)}.`;
    case "DISPUTED":
      return `Escalated to Negotiation Court (${o.dispute?.stage ?? "RAISED"}). Respond with evidence or proposed split %.`;
    case "SPLIT_SETTLED":
      return `Settled in Negotiation Court: ${amountText(o.dispute?.vendorPayout ?? 0)} paid to you (${Math.round((o.dispute?.vendorBps ?? 0) / 100)}% split).`;
    case "RELEASED":
      return `Paid. ${amountText(o.amount)} is yours.`;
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
