/**
 * Owner-side agent rules. Pure functions, no React, so the same checks run
 * whether an agent is created by voice or by hand. The AI only proposes a draft;
 * everything money-related is decided here.
 */

/**
 * Display name of the simulated money. 1 DemoINR = one simulated rupee; it has no real value. The on-chain test token that
 * backs it is still called DemoUSD in the contracts, so its address and ABI keep that name.
 */
export const CURRENCY = "DemoINR";
export const MAX_BUDGET = 50_000_000;
/** Each new purchase uses its own agent, so this leaves room for many demo runs. */
export const MAX_AGENTS = 60;

export const CATEGORIES = [
  { id: "DATA_PROCESSING", label: "Data processing" },
  { id: "RESEARCH", label: "Research" },
  { id: "DESIGN", label: "Design" },
  { id: "MARKETING", label: "Marketing" },
  { id: "ENGINEERING", label: "Engineering" },
  { id: "LANGUAGE", label: "Language and writing" },
  { id: "ENTERTAINMENT", label: "Entertainment" },
  { id: "ELECTRONICS", label: "Laptops and electronics" },
  { id: "GENERAL", label: "General" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c;
export const isCategory = (v: unknown): v is Category => CATEGORIES.some((c) => c.id === v);

const CATEGORY_ALIASES: Record<string, Category> = {
  data_processing: "DATA_PROCESSING",
  "data processing": "DATA_PROCESSING",
  "data-processing": "DATA_PROCESSING",
  data: "DATA_PROCESSING",
  "data cleaning": "DATA_PROCESSING",
  etl: "DATA_PROCESSING",
  research: "RESEARCH",
  analysis: "RESEARCH",
  analytics: "RESEARCH",
  design: "DESIGN",
  "ui/ux": "DESIGN",
  branding: "DESIGN",
  marketing: "MARKETING",
  seo: "MARKETING",
  advertising: "MARKETING",
  engineering: "ENGINEERING",
  software: "ENGINEERING",
  development: "ENGINEERING",
  coding: "ENGINEERING",
  language: "LANGUAGE",
  "language and writing": "LANGUAGE",
  writing: "LANGUAGE",
  translation: "LANGUAGE",
  entertainment: "ENTERTAINMENT",
  streaming: "ENTERTAINMENT",
  media: "ENTERTAINMENT",
  general: "GENERAL",
  other: "GENERAL",
};

/** Normalizes any category string into a canonical Category ID, or null if unknown. Prevents category-naming bypasses. */
export function normalizeCategory(v: unknown): Category | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (isCategory(trimmed)) return trimmed;
  const upper = trimmed.toUpperCase().replace(/[\s-]+/g, "_");
  if (isCategory(upper)) return upper;
  return CATEGORY_ALIASES[trimmed.toLowerCase().replace(/\s+/g, " ")] ?? null;
}

export const TTL_OPTIONS = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "24 hours" },
  { hours: 168, label: "7 days" },
] as const;
export const ttlLabel = (h: number) => TTL_OPTIONS.find((t) => t.hours === h)?.label ?? `${h} hours`;

import type { StoredCapsule } from "@/lib/capsule";

/** Extra limits the owner signs with the agent. Helpers can only tighten them. */
export type Policy = {
  /** No single purchase may be larger than this. */
  perTxCap?: number;
  /** Purchases above this need the owner's explicit approval (Guardian answers REVIEW). */
  reviewAbove?: number;
  /** Only these vendor wallets may be paid. Empty or missing means any vendor. */
  vendors?: string[];
};
/** Deepest chain of helpers: root agent is depth 0. */
export const MAX_DEPTH = 3;
export const MAX_VENDORS = 10;

export type AgentMode = "autonomous" | "ask_owner";

export type AgentRegistration = {
  agentWallet: string;
  nonce: string;
  deadline: number;
  ownerSig: string;
  agentSig: string;
  registeredAt: number;
  verifyingContract?: string;
  onChainTx?: string;
};

export type OnChainMission = {
  missionId: string;
  verifyingContract: string;
  tx?: string;
  block?: number;
  status: "PENDING" | "REGISTERED" | "FAILED";
  network?: "base-sepolia" | "local-evm";
  error?: string;
};

export type Agent = {
  id: string;
  name: string;
  parentId: string | null;
  task: string;
  category: Category;
  budget: number;
  /** Locked in escrow or paid out to vendors. Refunds give it back. */
  spent: number;
  expiresAt: number;
  status: "active" | "suspended" | "revoked";
  suspendedAt?: number;
  suspendedReason?: string;
  revokedAt?: number;
  via: "voice" | "manual" | "delegated";
  createdAt: number;
  /** Interaction mode: autonomous executes within limits; ask_owner always requires explicit owner confirmation. */
  mode?: AgentMode;
  /** Agent's own signing wallet address (private key stays server-side only). */
  agentWallet?: string;
  /** Owner + agent dual-signed registration proof for AgentRegistry. */
  agentRegistration?: AgentRegistration;
  /** On-chain MissionRegistry registration state. */
  onChainMission?: OnChainMission;
  /** The owner's signed statement of this agent's limits. Without it the agent cannot spend. */
  capsule?: StoredCapsule;
  /** Signed spending rules beyond category, budget and expiry. */
  policy?: Policy;
  /** Hash of the key that lets an outside agent program act as this agent. The key itself is shown once and never stored. */
  apiKeyHash?: string;
  apiKeyAt?: number;
  /** Nonce handed out for the signature that is being collected right now. */
  pendingNonce?: string;
  /** Pending registration nonce/deadline handed out alongside capsule signing. */
  pendingReg?: { nonce: string; deadline: number; agentSig: string; verifyingContract: string };
};

export type Draft = {
  name?: string;
  task: string;
  category: Category;
  budget: number;
  parentId: string | null;
  ttlHours: number;
  policy?: Policy;
  mode?: AgentMode;
};

/** Cleans untrusted policy input into a stable shape, or undefined when nothing is set. */
export function cleanPolicy(raw: unknown): Policy | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Record<keyof Policy, unknown>>;
  const num = (v: unknown) => {
    const n = Number(v);
    return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n > 0 ? Math.min(MAX_BUDGET, Math.round(n * 100) / 100) : undefined;
  };
  const perTxCap = num(r.perTxCap);
  const reviewAbove = num(r.reviewAbove);
  const vendors = Array.isArray(r.vendors)
    ? [...new Set(r.vendors.map((v) => String(v).toLowerCase().trim()).filter((v) => /^0x[0-9a-f]{40}$/.test(v)))].sort().slice(0, MAX_VENDORS)
    : [];
  const out: Policy = {};
  if (perTxCap !== undefined) out.perTxCap = perTxCap;
  if (reviewAbove !== undefined) out.reviewAbove = reviewAbove;
  if (vendors.length) out.vendors = vendors;
  return Object.keys(out).length ? out : undefined;
}

/** A helper starts from its parent's rules and may only make them stricter. */
export function attenuate(parent: Policy | undefined, child: Policy | undefined): Policy | undefined {
  if (!parent) return child;
  const out: Policy = {};
  const min = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));
  const perTxCap = min(parent.perTxCap, child?.perTxCap);
  const reviewAbove = min(parent.reviewAbove, child?.reviewAbove);
  if (perTxCap !== undefined) out.perTxCap = perTxCap;
  if (reviewAbove !== undefined) out.reviewAbove = reviewAbove;
  if (parent.vendors?.length) {
    const kept = child?.vendors?.length ? child.vendors.filter((v) => parent.vendors!.includes(v)) : parent.vendors;
    out.vendors = kept.length ? kept : parent.vendors;
  } else if (child?.vendors?.length) out.vendors = child.vendors;
  return Object.keys(out).length ? out : undefined;
}

export const depthOf = (agents: Agent[], id: string | null): number => {
  let d = 0;
  let cur = find(agents, id);
  while (cur?.parentId) {
    d += 1;
    cur = find(agents, cur.parentId);
  }
  return cur ? d : 0;
};

/** Indian digit grouping: 1,40,000 and 12,50,000 (lakh and crore), not 140,000. */
export const money = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
/** The same amount with the rupee sign, for places that have no room for the DemoINR name. */
export const inr = (n: number) => `₹${money(n)}`;

export const isSigned = (a: Agent) => !!a.capsule;
export const isExpired = (a: Agent, now = Date.now()) => a.expiresAt <= now;
export const isLive = (a: Agent, now = Date.now()) => a.status === "active" && !isExpired(a, now);
export const find = (agents: Agent[], id: string | null) => agents.find((a) => a.id === id);
export const childrenOf = (agents: Agent[], id: string) => agents.filter((a) => a.parentId === id);

/** Budget already promised to helpers (revoked helpers give theirs back; suspended helpers keep their slice frozen). */
export const allocated = (agents: Agent[], id: string) =>
  childrenOf(agents, id)
    .filter((c) => c.status === "active" || c.status === "suspended")
    .reduce((sum, c) => sum + c.budget, 0);

/** What the agent can still spend or hand to helpers. */
export const remaining = (agents: Agent[], a: Agent) => Math.max(0, a.budget - allocated(agents, a.id) - (a.spent ?? 0));

export function descendantIds(agents: Agent[], id: string): string[] {
  const out: string[] = [];
  const walk = (parent: string) => {
    for (const c of childrenOf(agents, parent)) {
      out.push(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

export const cleanText = (s: string, max: number) =>
  s
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Returns a plain-English reason the draft is not allowed, or null when it is fine. */
export function validateDraft(agents: Agent[], draft: Draft, now = Date.now()): string | null {
  if (agents.length >= MAX_AGENTS) return `That is the most agents this demo holds (${MAX_AGENTS}). Revoke one first.`;
  if (!cleanText(draft.task, 120)) return "Tell me what job this agent should do.";
  if (!isCategory(draft.category)) return "Pick a category for the job.";
  if (!Number.isFinite(draft.budget) || draft.budget <= 0) return "The budget must be more than zero.";
  if (draft.budget > MAX_BUDGET) return `The most I can set is ${money(MAX_BUDGET)} ${CURRENCY}.`;
  if (!Number.isFinite(draft.ttlHours) || draft.ttlHours < 1 || draft.ttlHours > 168) return "Pick how long it lasts.";
  const pol = cleanPolicy(draft.policy);
  if (pol?.perTxCap !== undefined && pol.perTxCap > draft.budget) return "The per-purchase cap cannot be bigger than the agent's budget.";
  if (pol?.perTxCap !== undefined && pol.reviewAbove !== undefined && pol.reviewAbove > pol.perTxCap) return "Asking for approval above the cap makes no sense. Lower the approval amount.";

  if (draft.parentId) {
    const parent = find(agents, draft.parentId);
    if (!parent) return "I could not find that parent agent.";
    if (!isLive(parent, now)) return `${parent.name} is ${parent.status === "revoked" ? "revoked" : parent.status === "suspended" ? "suspended" : "expired"}, so it cannot have helpers.`;
    const left = remaining(agents, parent);
    if (draft.budget > left) return `${parent.name} only has ${money(left)} ${CURRENCY} left to give. A helper can never get more than that.`;
    if (draft.category !== parent.category) return `A helper must stay in its parent's category (${categoryLabel(parent.category)}).`;
    if (depthOf(agents, parent.id) + 1 > MAX_DEPTH) return `Helpers can only go ${MAX_DEPTH} levels deep. ${parent.name} cannot have more helpers.`;
  }
  return null;
}

export function nextName(agents: Agent[]) {
  const n = agents.length;
  return n < 26 ? `Agent ${String.fromCharCode(65 + n)}` : `Agent ${n + 1}`;
}

const policyField = (p: Policy | undefined) => (p ? { policy: p } : {});

export function createAgent(
  agents: Agent[],
  draft: Draft,
  via: Agent["via"],
  now = Date.now()
): { agents: Agent[]; agent: Agent } | { error: string } {
  const error = validateDraft(agents, draft, now);
  if (error) return { error };
  const parent = find(agents, draft.parentId);
  // A helper can never outlive its parent.
  const own = now + draft.ttlHours * 3_600_000;
  const agent: Agent = {
    id: `ag_${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: cleanText(draft.name ?? "", 30) || nextName(agents),
    parentId: parent?.id ?? null,
    task: cleanText(draft.task, 120),
    category: parent ? parent.category : draft.category,
    budget: Math.round(draft.budget * 100) / 100,
    spent: 0,
    expiresAt: parent ? Math.min(own, parent.expiresAt) : own,
    ...policyField(attenuate(parent?.policy, cleanPolicy(draft.policy))),
    ...(draft.mode === "ask_owner" ? { mode: "ask_owner" as const } : parent?.mode === "ask_owner" ? { mode: "ask_owner" as const } : {}),
    status: "active",
    via,
    createdAt: now,
  };
  return { agents: [...agents, agent], agent };
}

/** Revoking an agent revokes every helper under it. Its parent and siblings are untouched. */
export function revokeCascade(agents: Agent[], id: string, now = Date.now()): Agent[] {
  const gone = new Set([id, ...descendantIds(agents, id)]);
  return agents.map((a) => (gone.has(a.id) ? { ...a, status: "revoked" as const, revokedAt: a.revokedAt ?? now } : a));
}

/** Temporarily pauses one agent (and blocks its helpers via ancestor checks) without returning allocation or permanently revoking it. */
export function suspendAgent(agents: Agent[], id: string, now = Date.now(), reason?: string): Agent[] {
  return agents.map((a) =>
    a.id === id && a.status === "active"
      ? { ...a, status: "suspended" as const, suspendedAt: now, ...(reason ? { suspendedReason: cleanText(reason, 140) } : {}) }
      : a
  );
}

/** Resumes a temporarily suspended agent back to active. Never resurrects a revoked agent. */
export function unsuspendAgent(agents: Agent[], id: string): Agent[] {
  return agents.map((a) => {
    if (a.id !== id || a.status !== "suspended") return a;
    const { suspendedAt: _sa, suspendedReason: _sr, ...rest } = a;
    void _sa;
    void _sr;
    return { ...rest, status: "active" as const };
  });
}

const key = (address: string) => `pp_agents_v1_${address.toLowerCase()}`;

export function loadAgents(address: string): Agent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(address)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .map((a) => (a && typeof a === "object" && typeof a.spent !== "number" ? { ...a, spent: 0 } : a))
      .filter(
        (a): a is Agent =>
          a &&
          typeof a.id === "string" &&
          typeof a.name === "string" &&
          typeof a.task === "string" &&
          isCategory(a.category) &&
          typeof a.budget === "number" &&
          typeof a.expiresAt === "number" &&
          (a.status === "active" || a.status === "suspended" || a.status === "revoked")
      )
      .slice(0, MAX_AGENTS);
  } catch {
    return [];
  }
}

export function saveAgents(address: string, agents: Agent[]) {
  try {
    localStorage.setItem(key(address), JSON.stringify(agents));
  } catch {
    /* storage blocked: the dashboard still works for this visit */
  }
}

export function clearSavedAgents(address: string) {
  try {
    localStorage.removeItem(key(address));
  } catch {
    /* nothing to clear */
  }
}
