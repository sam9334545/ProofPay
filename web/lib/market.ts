import { makeChainEvent, sha256, verifyEventsSync } from "@/lib/hashchain-sync";
import { canonical } from "@/lib/hashchain";
import { capsuleIntact, type CapsuleFields } from "@/lib/capsule";
import { CURRENCY, MAX_BUDGET, categoryLabel, money, type Agent, type Category } from "@/lib/agents";
import type { Role } from "@/lib/auth";
import type { Anchor } from "@/lib/anchor";

/**
 * Marketplace rules: Guardian checks, delivery checks, hash-chained events.
 * Pure functions only (no storage), so every rule can be tested on its own.
 * Money is simulated DemoUSD. The server is the only place these run.
 */

export type Account = {
  address: string;
  role: Role;
  org: string;
  contact: string;
  gst?: string;
  category?: Category;
  createdAt: number;
  demo?: boolean;
};

export type Service = {
  id: string;
  vendor: string;
  vendorName: string;
  title: string;
  description: string;
  category: Category;
  /** The vendor's public asking price. Without a floorPrice it is also the lowest they will take. */
  price: number;
  /** Private walk-away price. When set (and at most the asking price) buyers' agents may negotiate down to it. Never sent to buyers. */
  floorPrice?: number;
  /** false: the vendor's agent never accepts alone; a good offer waits for the vendor to approve it. */
  autoNegotiate?: boolean;
  /** Up to two things the vendor needs to know before quoting. The buyer's agent asks its owner only when these are needed. */
  questions?: string[];
  /** Added when a listing is sent to buyers: true if the vendor is open to negotiation. The floor itself is never sent. */
  negotiable?: boolean;
  turnaroundHours: number;
  active: boolean;
  /** Seeded demo vendors answer on their own so an owner can test alone. */
  demo?: boolean;
  createdAt: number;
};

export type Check = { id: string; ok: boolean; label: string };
/** REVIEW means every hard rule passed but the owner must approve this one by hand. */
export type Verdict = { decision: "APPROVE" | "REVIEW" | "BLOCK"; checks: Check[]; reasons: string[]; /** Soft warnings. They never change the decision. */ advisories?: string[] };

export type Criteria = { format: "any" | "csv" | "json" | "txt"; minChars: number; notes: string };

export type Deliverable = {
  name: string;
  size: number;
  sha256: string;
  text: string;
  submittedAt: number;
  checks: Check[];
};

export type OrderStatus =
  | "BLOCKED"
  | "PROPOSED"
  | "PENDING"
  | "ACCEPTED"
  | "SUBMITTED"
  | "REJECTED"
  | "RELEASED"
  | "DECLINED"
  | "CANCELLED"
  | "EXPIRED"
  | "REFUNDED";

export const FINAL: OrderStatus[] = ["BLOCKED", "RELEASED", "DECLINED", "CANCELLED", "EXPIRED", "REFUNDED"];
/** Statuses where DemoUSD sits in escrow. */
export const LOCKED: OrderStatus[] = ["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED"];
export const isFinal = (s: OrderStatus) => FINAL.includes(s);

export type Mandate = { category: Category; budget: number; left: number; expiresAt: number; hash: string; capsuleHash?: string; signer?: string };

export type Order = {
  id: string;
  owner: string;
  ownerOrg: string;
  agentId: string;
  agentName: string;
  vendor: string;
  vendorName: string;
  serviceId: string;
  serviceTitle: string;
  category: Category;
  task: string;
  amount: number;
  criteria: Criteria;
  status: OrderStatus;
  verdict: Verdict;
  mandate: Mandate;
  createdAt: number;
  fundedAt?: number;
  acceptBy?: number;
  acceptedAt?: number;
  deliverBy?: number;
  submittedAt?: number;
  closedAt?: number;
  revisions: number;
  /** Hash and count of this order's newest event, written with every event so removing the newest ones is detectable. */
  headHash?: string;
  eventCount?: number;
  /** Set while the owner or vendor has shared a public verification link. */
  shareToken?: string;
  sharedAt?: number;
  /** Where this order's record was written on a public chain. Newest last. */
  anchors?: Anchor[];
  /** Set when the price came from a completed negotiation. floor is the lowest price the vendor agreed to for this order. */
  negotiation?: { id: string; floor: number };
  reason?: string;
  deliverable?: Deliverable;
  demo?: boolean;
};

export type EventRec = {
  seq: number;
  orderId: string;
  type: string;
  actor: "owner" | "vendor" | "guardian" | "system";
  at: number;
  payload: Record<string, string | number | boolean | null>;
  prevHash: string;
  hash: string;
  /** Position and link in the global ledger across all orders. */
  gseq?: number;
  gprev?: string;
  ghash?: string;
};

export const HOUR = 3_600_000;
export const ACCEPT_WINDOW = 24 * HOUR;
export const MAX_DELIVERABLE_CHARS = 200_000;

export { canonical } from "@/lib/hashchain";
export { sha256 } from "@/lib/hashchain-sync";

export function mandateOf(agent: Agent, owner: string, left: number): Mandate {
  const hash = sha256(canonical({ agent: agent.id, owner, category: agent.category, budget: agent.budget, expiresAt: agent.expiresAt }));
  return { category: agent.category, budget: agent.budget, left, expiresAt: agent.expiresAt, hash, ...(agent.capsule ? { capsuleHash: agent.capsule.hash, signer: agent.capsule.signer } : {}) };
}

/** What the owner's signature covers, rebuilt from the agent as it is stored right now. */
export const capsuleFields = (agent: Agent, owner: string): CapsuleFields => ({
  owner,
  id: agent.id,
  name: agent.name,
  task: agent.task,
  category: agent.category,
  budget: agent.budget,
  expiresAt: agent.expiresAt,
  parentHash: agent.capsule?.parentHash ?? null,
  ...(agent.policy ? { policy: agent.policy } : {}),
});

const STOP = new Set(["need", "want", "with", "from", "that", "this", "have", "please", "some", "the", "and", "for", "get", "done", "work", "your", "budget", "service", "services"]);
const words = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));

/**
 * Scope drift: does the thing being bought look related to the agent's job?
 * Advisory only. It can add a warning for the owner but can never approve or block anything.
 */
export function scopeDrift(agent: Pick<Agent, "task" | "name">, service: Pick<Service, "title" | "description">): string | null {
  const job = words(agent.task);
  if (job.size === 0) return null;
  const listing = words(`${service.title} ${service.description}`);
  for (const w of job) if (listing.has(w)) return null;
  return `"${service.title}" does not look related to ${agent.name}'s job ("${agent.task}"). Check this is what you meant to buy.`;
}

/** The Guardian: deterministic rules decide. Nothing here can be talked into approving. */
export function guardianCheck(input: { agent: Agent; owner: string; left: number; service: Service; amount: number; now: number; floor?: number }): Verdict {
  const { agent, owner, left, service, amount, now } = input;
  // Only a server-validated negotiation may lower the minimum, and never below the vendor's own floor.
  const minPrice = input.floor !== undefined && service.floorPrice !== undefined && input.floor >= service.floorPrice ? input.floor : service.price;
  const validAmount = Number.isFinite(amount) && amount > 0 && amount <= MAX_BUDGET;
  const checks: Check[] = [
    { id: "AGENT_ACTIVE", ok: agent.status === "active", label: "The agent has not been revoked" },
    { id: "CAPSULE_SIGNED", ok: !!agent.capsule, label: "The owner signed this agent's limits with their wallet" },
    { id: "CAPSULE_UNCHANGED", ok: !agent.capsule || capsuleIntact(capsuleFields(agent, owner), agent.capsule).ok, label: "The limits are exactly what the owner signed" },
    { id: "NOT_EXPIRED", ok: agent.expiresAt > now, label: "The agent's authority has not expired" },
    { id: "CATEGORY_ALLOWED", ok: service.category === agent.category, label: `The purchase is in the agent's category (${categoryLabel(agent.category)})` },
    { id: "LISTING_ACTIVE", ok: service.active, label: "The vendor's listing is open" },
    { id: "NOT_SELF_DEAL", ok: service.vendor !== owner, label: "The vendor is a different account (you cannot buy from yourself)" },
    { id: "AMOUNT_VALID", ok: validAmount, label: "The amount is a valid number" },
    { id: "PRICE_MET", ok: validAmount && amount >= minPrice, label: `The offer meets the vendor's price (${money(minPrice)} ${CURRENCY})` },
    { id: "BUDGET_AVAILABLE", ok: validAmount && amount <= left, label: `The agent has enough budget left (${money(left)} ${CURRENCY})` },
  ];
  const pol = agent.policy;
  if (pol?.vendors?.length) checks.push({ id: "VENDOR_ALLOWED", ok: pol.vendors.includes(service.vendor), label: "The vendor is on the owner's approved list" });
  if (pol?.perTxCap !== undefined) checks.push({ id: "PER_TX_CAP", ok: validAmount && amount <= pol.perTxCap, label: `The purchase is within the per-purchase cap (${money(pol.perTxCap)} ${CURRENCY})` });
  const reasons = checks.filter((c) => !c.ok).map((c) => failText(c.id, { agent, left, service, amount }));
  const drift = scopeDrift(agent, service);
  const advisories = drift ? [drift] : [];
  if (reasons.length) return { decision: "BLOCK", checks, reasons, ...(advisories.length ? { advisories } : {}) };
  if (pol?.reviewAbove !== undefined && amount > pol.reviewAbove) {
    return { decision: "REVIEW", checks, reasons: [`Needs your approval: ${money(amount)} ${CURRENCY} is above the ${money(pol.reviewAbove)} ${CURRENCY} you set for ${agent.name}.`], ...(advisories.length ? { advisories } : {}) };
  }
  return { decision: "APPROVE", checks, reasons: [], ...(advisories.length ? { advisories } : {}) };
}

function failText(id: string, c: { agent: Agent; left: number; service: Service; amount: number }) {
  switch (id) {
    case "AGENT_ACTIVE":
      return `Blocked: ${c.agent.name} has been revoked.`;
    case "CAPSULE_SIGNED":
      return `Blocked: the owner has not signed ${c.agent.name}'s limits yet. Sign them with your wallet first.`;
    case "CAPSULE_UNCHANGED":
      return `Blocked: ${c.agent.name}'s limits do not match what the owner signed, so they cannot be trusted.`;
    case "NOT_EXPIRED":
      return `Blocked: ${c.agent.name}'s authority has expired.`;
    case "CATEGORY_ALLOWED":
      return `Blocked: this is ${categoryLabel(c.service.category)}, but ${c.agent.name} may only buy ${categoryLabel(c.agent.category)}.`;
    case "LISTING_ACTIVE":
      return "Blocked: the vendor has paused this listing.";
    case "NOT_SELF_DEAL":
      return "Blocked: this listing belongs to your own wallet. Buying from yourself is not allowed.";
    case "AMOUNT_VALID":
      return "Blocked: the amount is not valid.";
    case "VENDOR_ALLOWED":
      return `Blocked: ${c.service.vendorName} is not on ${c.agent.name}'s approved vendor list.`;
    case "PER_TX_CAP":
      return `Blocked: ${money(c.amount)} ${CURRENCY} is above the ${money(c.agent.policy?.perTxCap ?? 0)} ${CURRENCY} limit for one purchase.`;
    case "PRICE_MET":
      return `Blocked: the vendor asks at least ${money(c.service.price)} ${CURRENCY}.`;
    default:
      return `Blocked: ${c.agent.name} only has ${money(c.left)} ${CURRENCY} left, and this costs ${money(c.amount)}.`;
  }
}

/** Plain, deterministic checks on a delivery. They show facts; a person still decides. */
export function checkDeliverable(name: string, text: string, criteria: Criteria): Check[] {
  const checks: Check[] = [];
  checks.push({ id: "NOT_EMPTY", ok: text.trim().length > 0, label: "The delivery is not empty" });
  checks.push({ id: "SIZE_OK", ok: text.length <= MAX_DELIVERABLE_CHARS, label: "The delivery is within the size limit" });
  if (criteria.minChars > 0) {
    checks.push({ id: "MIN_LENGTH", ok: text.trim().length >= criteria.minChars, label: `At least ${criteria.minChars} characters` });
  }
  if (criteria.format === "json") {
    let ok = false;
    try {
      JSON.parse(text);
      ok = true;
    } catch {
      /* not JSON */
    }
    checks.push({ id: "FORMAT_JSON", ok, label: "It is valid JSON" });
  } else if (criteria.format === "csv") {
    const lines = text.trim().split(/\r?\n/);
    const cols = (lines[0] ?? "").split(",").length;
    const ok = lines.length >= 2 && cols >= 2 && lines.every((l) => l.split(",").length === cols);
    checks.push({ id: "FORMAT_CSV", ok, label: "It is a CSV with the same number of columns on every row" });
  } else if (criteria.format === "txt") {
    checks.push({ id: "FORMAT_TXT", ok: !/^[\[{]/.test(text.trim()), label: "It is plain text" });
  }
  void name;
  return checks;
}

/** One chain per order: each event's hash covers the one before, so edits show up. */
export function makeEvent(prev: EventRec | undefined, orderId: string, type: string, actor: EventRec["actor"], payload: EventRec["payload"], at: number): EventRec {
  return makeChainEvent(prev, orderId, type, actor, payload, at);
}

export function verifyChain(events: EventRec[], expected?: { headHash?: string | null; count?: number | null }): boolean {
  return verifyEventsSync(events, expected).ok;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  BLOCKED: "Blocked by Guardian",
  PROPOSED: "Waiting for owner to fund",
  PENDING: "Waiting for vendor",
  ACCEPTED: "In progress",
  SUBMITTED: "Delivered, waiting for owner",
  REJECTED: "Sent back to vendor",
  RELEASED: "Paid",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired, refunded",
  REFUNDED: "Refunded",
};
