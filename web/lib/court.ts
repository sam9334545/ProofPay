import { cleanText } from "@/lib/agents";
import type { DisputeRecord, Order } from "@/lib/market";

/**
 * Deterministic Negotiation Court rule evaluator (SKILL §5 Feature 12).
 * Evaluates objective evidence (delivery existence, deadline, deliverable format/size checks)
 * and suggests an initial split percentage; subjective cases invite arbitrator/owner settlement.
 */
export function evaluateDisputeRules(order: Order, now: number): DisputeRecord["ruleEvaluation"] {
  const reasons: string[] = [];
  if (!order.deliverable) {
    if (order.deliverBy && now > order.deliverBy) {
      reasons.push("Vendor missed the delivery deadline with no deliverable submitted.");
      return { outcome: "FULL_REFUND_RECOMMENDED", suggestedVendorPct: 0, reasons };
    }
    reasons.push("No deliverable has been uploaded yet; partial/escrow settlement requires owner/arbitrator review.");
    return { outcome: "SPLIT_REVIEW", suggestedVendorPct: 0, reasons };
  }

  const failedChecks = order.deliverable.checks.filter((c) => !c.ok);
  const late = !!order.deliverBy && order.deliverable.submittedAt > order.deliverBy;
  if (late) reasons.push("Deliverable was submitted past the agreed turnaround deadline.");
  if (failedChecks.length > 0) {
    reasons.push(`Automated format/size checks failed: ${failedChecks.map((c) => c.label).join("; ")}.`);
  } else {
    reasons.push("All automated deliverable format, length, and SHA-256 integrity checks passed.");
  }

  if (failedChecks.length > 0 && late) {
    return { outcome: "FULL_REFUND_RECOMMENDED", suggestedVendorPct: 25, reasons };
  }
  if (failedChecks.length > 0) {
    return { outcome: "SPLIT_REVIEW", suggestedVendorPct: 50, reasons };
  }
  if (late) {
    return { outcome: "SPLIT_REVIEW", suggestedVendorPct: 80, reasons };
  }
  return { outcome: "FULL_PAYOUT_RECOMMENDED", suggestedVendorPct: 100, reasons };
}

export function strictPct(v: unknown): number | null {
  if (typeof v === "boolean" || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n);
}

export function clampPct(v: unknown, fallback = 50): number {
  return strictPct(v) ?? fallback;
}

export function splitAmounts(amount: number, vendorPct: number) {
  const pct = clampPct(vendorPct);
  const vendorBps = pct * 100;
  const vendorPayout = Math.round(((amount * vendorBps) / 10_000) * 100) / 100;
  const ownerRefund = Math.round((amount - vendorPayout) * 100) / 100;
  return { pct, vendorBps, vendorPayout, ownerRefund };
}

export const DISPUTE_RESPONSE_WINDOW_MS = 48 * 3_600_000;

export function createDisputeRecord(
  order: Order,
  raisedBy: "owner" | "vendor",
  claim: string,
  proposedVendorPct: number | undefined,
  now: number
): DisputeRecord {
  const ruleEvaluation = evaluateDisputeRules(order, now);
  const initialPct = clampPct(proposedVendorPct, ruleEvaluation.suggestedVendorPct);
  return {
    stage: "RAISED",
    raisedBy,
    openedAt: now,
    responseDeadline: now + DISPUTE_RESPONSE_WINDOW_MS,
    claim: cleanText(claim, 300) || "Quality or scope disagreement escalated to Negotiation Court.",
    proposedVendorPct: initialPct,
    ...(raisedBy === "owner" ? { buyerProposedVendorPct: initialPct } : { sellerProposedVendorPct: initialPct }),
    ruleEvaluation,
  };
}
