import type { SellerRules } from "@/lib/seller-agent";
import { makeChainEvent, sha256, verifyEventsSync } from "@/lib/hashchain-sync";
import { canonical } from "@/lib/hashchain";
import { capsuleIntact, defaultVerifyingContract, isLegacyCapsule, type CapsuleFields } from "@/lib/capsule";
import { CURRENCY, MAX_BUDGET, categoryLabel, money, type Agent, type Category } from "@/lib/agents";
import type { Role } from "@/lib/auth";
import type { Anchor } from "@/lib/anchor";

/**
 * Marketplace rules: Guardian checks, delivery checks, hash-chained events.
 * Pure functions only (no storage), so every rule can be tested on its own.
 * Money is simulated DemoINR. The server is the only place these run.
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
  /** Sellers who signed up with ID and password are listed only once verified. */
  needsVerify?: boolean;
  verification?: import("@/lib/verify-business").Verification;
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
  /** The rules the seller's own agent bargains by. Private, like the lowest price. */
  agent?: SellerRules;
  /** Up to two things the vendor needs to know before quoting. The buyer's agent asks its owner only when these are needed. */
  questions?: string[];
  /** Added when a listing is sent to buyers: true if the vendor is open to negotiation. The floor itself is never sent. */
  negotiable?: boolean;
  turnaroundHours: number;
  active: boolean;
  /** True when this service is backed by an automated seller agent (via /api/agent/seller/*). */
  agentBacked?: boolean;
  /** Seeded demo vendors answer on their own so an owner can test alone. */
  demo?: boolean;
  /** Made-up rating and job count for [DEMO] sellers only. Always shown with the word "sample". */
  sample?: { rating: number; jobs: number };
  createdAt: number;
};

export type Check = { id: string; ok: boolean; label: string };
/** REVIEW means every hard rule passed but the owner must approve this one by hand. */
export type Verdict = {
  decision: "APPROVE" | "REVIEW" | "BLOCK";
  checks: Check[];
  reasons: string[];
  /** Soft warnings. They never change the decision. */
  advisories?: string[];
  /** Optional AI advisory (may only escalate APPROVE -> REVIEW/BLOCK, never weaken BLOCK). */
  aiAdvisory?: { drift: "low" | "medium" | "high"; why: string; source: "openai" | "deterministic"; escalatedFrom?: "APPROVE" | "REVIEW" };
};

export type Criteria = { format: "any" | "csv" | "json" | "txt"; minChars: number; notes: string };

/** Inputs the owner (through the agent) hands to the vendor with an order: text file, links, and/or brief. */
export type OrderInput = {
  name?: string;
  size?: number;
  sha256?: string;
  text?: string;
  links?: string[];
  brief?: string;
  attachedAt: number;
};
export type OrderMessage = { id: string; sender: "owner" | "vendor"; text: string; at: number };
export const MAX_INPUT_CHARS = 100_000;

export type Deliverable = {
  name: string;
  size: number;
  sha256: string;
  text: string;
  submittedAt: number;
  checks: Check[];
};

export type DisputeRecord = {
  stage: "RAISED" | "SELLER_RESPONDED" | "SETTLED";
  raisedBy: "owner" | "vendor";
  openedAt: number;
  responseDeadline?: number;
  claim: string;
  proposedVendorPct: number;
  buyerProposedVendorPct?: number;
  sellerResponse?: string;
  sellerProposedVendorPct?: number;
  respondedAt?: number;
  ruleEvaluation: {
    outcome: "FULL_REFUND_RECOMMENDED" | "FULL_PAYOUT_RECOMMENDED" | "SPLIT_REVIEW";
    suggestedVendorPct: number;
    reasons: string[];
  };
  vendorBps?: number;
  vendorPayout?: number;
  ownerRefund?: number;
  rationale?: string;
  resolvedBy?: "rule" | "arbitrator" | "mutual";
  resolvedAt?: number;
  onChainTx?: string;
};

export type OrderStatus =
  | "BLOCKED"
  | "PROPOSED"
  | "PENDING"
  | "ACCEPTED"
  | "SUBMITTED"
  | "REJECTED"
  | "DISPUTED"
  | "SPLIT_SETTLED"
  | "RELEASED"
  | "DECLINED"
  | "CANCELLED"
  | "EXPIRED"
  | "REFUNDED";

export const FINAL: OrderStatus[] = ["BLOCKED", "RELEASED", "SPLIT_SETTLED", "DECLINED", "CANCELLED", "EXPIRED", "REFUNDED"];
/** Statuses where DemoINR sits in escrow. */
export const LOCKED: OrderStatus[] = ["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED", "DISPUTED"];
export const isFinal = (s: OrderStatus) => FINAL.includes(s);

export type Mandate = { category: Category; budget: number; left: number; expiresAt: number; hash: string; capsuleHash?: string; signer?: string; version?: "1" | "2" };

export type SignedPurchaseIntent = {
  missionId: string;
  agentWallet: string;
  vendor: string;
  amountCents: string;
  category: string;
  taskHash: string;
  nonce: string;
  deadline: string;
  signature: string;
};

export type SignedGuardianAttestation = {
  intentHash: string;
  missionId: string;
  decision: 0 | 1 | 2;
  validUntil: string;
  guardianNonce: string;
  signature: string;
  signer: string;
};

export type OnChainEscrowState = {
  escrowId?: string;
  tx?: string;
  block?: number;
  network?: "base-sepolia" | "local-evm";
  status: "SIMULATED" | "FUNDED" | "SUBMITTED" | "RELEASED" | "REFUNDED" | "SPLIT_SETTLED" | "REVERTED";
  verified?: boolean;
  revertReason?: string;
  errorName?: string;
};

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
  /** Payment promise: if the owner stays silent after delivery, the money is released to the vendor at this time (only when the delivery checks passed). */
  releaseBy?: number;
  /** Set when the promise ran out but the delivery checks had failed, so the money stays put until the owner (or Court) decides. */
  releaseHeld?: boolean;
  /** True when the payment was released by the promise clock and not by the owner. */
  autoReleased?: boolean;
  revisions: number;
  /** Hash and count of this order's newest event, written with every event so removing the newest ones is detectable. */
  headHash?: string;
  eventCount?: number;
  /** Set while the owner or vendor has shared a public verification link. */
  shareToken?: string;
  sharedAt?: number;
  /** Where this order's record was written on a public chain. Newest last. */
  anchors?: Anchor[];
  /** Automatic milestone anchoring status. */
  anchorStatus?: { state: "NONE" | "PENDING" | "VERIFIED" | "FAILED"; lastError?: string; attempts: number; lastMilestone?: string };
  /** Agent-signed PurchaseIntent (EIP-712) for ProofPayEscrow.createEscrowWithIntent. */
  intent?: SignedPurchaseIntent;
  /** Guardian EIP-712 attestation countersigning the PurchaseIntent. */
  attestation?: SignedGuardianAttestation;
  /** Actual on-chain escrow or revert state (when executed on Base Sepolia or local EVM). */
  onChainEscrow?: OnChainEscrowState;
  /** Set when the price came from a completed negotiation. floor is the lowest price the vendor agreed to for this order. */
  negotiation?: { id: string; floor: number };
  dispute?: DisputeRecord;
  reason?: string;
  /** The buyer's file, links, and/or brief for the vendor. */
  input?: OrderInput;
  /** Per-order thread between owner and vendor (contents private to participants; hashes logged in Black Box). */
  messages?: OrderMessage[];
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

/**
 * Payment promise. Indian law (MSMED Act s.15) expects micro and small suppliers to be paid within 15 days, or 45 days
 * with a written agreement. Our promise is much shorter: after a delivery that passes its checks, the owner has this long
 * to release or send it back. Default 72 h (the same as the contract's review window). Set REVIEW_WINDOW_HOURS to change
 * it (for a live demo use e.g. 0.05 for three minutes). Clamped between about one minute and the 15-day legal limit.
 */
export const STATUTORY_DAYS = { noAgreement: 15, withAgreement: 45 } as const;
export function reviewWindowMs(): number {
  const hours = Number(process.env.REVIEW_WINDOW_HOURS);
  const h = Number.isFinite(hours) && hours > 0 ? hours : 72;
  return Math.round(Math.min(STATUTORY_DAYS.noAgreement * 24, Math.max(0.02, h)) * HOUR);
}
/** When the owner's review time ends for a delivered order. Older orders without a stored time are measured from the delivery. */
export function releaseDeadline(o: Pick<Order, "status" | "releaseBy" | "submittedAt">): number | null {
  if (o.status !== "SUBMITTED") return null;
  if (o.releaseBy) return o.releaseBy;
  return o.submittedAt ? o.submittedAt + reviewWindowMs() : null;
}
export const MAX_DELIVERABLE_CHARS = 200_000;

export { canonical } from "@/lib/hashchain";
export { sha256 } from "@/lib/hashchain-sync";

export function mandateOf(agent: Agent, owner: string, left: number): Mandate {
  const hash = sha256(canonical({ agent: agent.id, owner, category: agent.category, budget: agent.budget, expiresAt: agent.expiresAt }));
  return {
    category: agent.category,
    budget: agent.budget,
    left,
    expiresAt: agent.expiresAt,
    hash,
    ...(agent.capsule ? { capsuleHash: agent.capsule.hash, signer: agent.capsule.signer, version: isLegacyCapsule(agent.capsule) ? "1" : "2" } : {}),
  };
}

/** What the owner's signature covers, rebuilt from the agent as it is stored right now. */
export const capsuleFields = (agent: Agent, owner: string): CapsuleFields => {
  const legacy = isLegacyCapsule(agent.capsule);
  return {
    owner,
    id: agent.id,
    name: agent.name,
    task: agent.task,
    category: agent.category,
    budget: agent.budget,
    expiresAt: agent.expiresAt,
    parentHash: agent.capsule?.parentHash ?? null,
    ...(agent.policy ? { policy: agent.policy } : {}),
    ...(agent.agentWallet || agent.capsule?.agentWallet ? { agentWallet: agent.capsule?.agentWallet ?? agent.agentWallet } : {}),
    delegationAllowed: true,
    version: legacy ? "1" : "2",
    ...(legacy ? {} : { verifyingContract: agent.capsule?.verifyingContract ?? defaultVerifyingContract() }),
  };
};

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

function ancestorsActive(agent: Agent, allAgents: Agent[] | undefined, now: number): { ok: boolean; why?: string } {
  if (!allAgents?.length) return { ok: true };
  let curId = agent.parentId;
  let hops = 0;
  while (curId && hops < 10) {
    const p = allAgents.find((a) => a.id === curId);
    if (!p) return { ok: false, why: "Parent agent is missing." };
    if (p.status === "suspended") return { ok: false, why: `Parent agent (${p.name}) is temporarily suspended.` };
    if (p.status !== "active") return { ok: false, why: `Parent agent (${p.name}) has been revoked.` };
    if (p.expiresAt <= now) return { ok: false, why: `Parent agent (${p.name}) has expired.` };
    curId = p.parentId;
    hops += 1;
  }
  return { ok: true };
}

/** The Guardian: deterministic rules decide. Nothing here can be talked into approving. */
export function guardianCheck(input: {
  agent: Agent;
  owner: string;
  left: number;
  service: Service;
  amount: number;
  now: number;
  floor?: number;
  killSwitchPaused?: boolean;
  agents?: Agent[];
}): Verdict {
  const { agent, owner, left, service, amount, now } = input;
  // Only a server-validated negotiation may lower the minimum, and never below the vendor's own floor.
  const minPrice = input.floor !== undefined && service.floorPrice !== undefined && input.floor >= service.floorPrice ? input.floor : service.price;
  const validAmount = Number.isFinite(amount) && amount > 0 && amount <= MAX_BUDGET;
  const anc = ancestorsActive(agent, input.agents, now);
  const checks: Check[] = [
    { id: "KILL_SWITCH_CLEAR", ok: !input.killSwitchPaused, label: "Owner emergency kill switch is not active" },
    { id: "AGENT_ACTIVE", ok: agent.status === "active" && anc.ok, label: "The agent and all parent agents are active" },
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
  const reasons = checks.filter((c) => !c.ok).map((c) => failText(c.id, { agent, left, service, amount, ancestorWhy: anc.why }));
  const drift = scopeDrift(agent, service);
  const advisories = drift ? [drift] : [];
  if (isLegacyCapsule(agent.capsule)) {
    advisories.push("Legacy EIP-712 v1 capsule: re-sign with v2 to enforce cap, approval threshold, and vendor allowlist on-chain.");
  }
  if (reasons.length) return { decision: "BLOCK", checks, reasons, ...(advisories.length ? { advisories } : {}) };
  if (pol?.reviewAbove !== undefined && amount > pol.reviewAbove) {
    return {
      decision: "REVIEW",
      checks,
      reasons: [`Needs your approval: ${money(amount)} ${CURRENCY} is above the ${money(pol.reviewAbove)} ${CURRENCY} you set for ${agent.name}.`],
      ...(advisories.length ? { advisories } : {}),
    };
  }
  if (agent.mode === "ask_owner") {
    return {
      decision: "REVIEW",
      checks,
      reasons: [`Needs your approval: ${agent.name} is in Ask-the-Owner mode.`],
      ...(advisories.length ? { advisories } : {}),
    };
  }
  return { decision: "APPROVE", checks, reasons: [], ...(advisories.length ? { advisories } : {}) };
}

function failText(id: string, c: { agent: Agent; left: number; service: Service; amount: number; ancestorWhy?: string }) {
  switch (id) {
    case "KILL_SWITCH_CLEAR":
      return "Blocked: the owner emergency kill switch is active. Resume your account before spending.";
    case "AGENT_ACTIVE":
      return c.ancestorWhy
        ? `Blocked: ${c.ancestorWhy}`
        : c.agent.status === "suspended"
          ? `Blocked: ${c.agent.name} is temporarily suspended${c.agent.suspendedReason ? ` (${c.agent.suspendedReason})` : ""}. Resume it to spend.`
          : `Blocked: ${c.agent.name} has been revoked.`;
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
  DISPUTED: "Disputed (Court)",
  SPLIT_SETTLED: "Settled (Split payout)",
  RELEASED: "Paid",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired, refunded",
  REFUNDED: "Refunded",
};
