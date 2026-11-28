/**
 * Owner-side agent rules. Pure functions, no React, so the same checks run
 * whether an agent is created by voice or by hand. The AI only proposes a draft;
 * everything money-related is decided here.
 */

export const CURRENCY = "DemoUSD";
export const MAX_BUDGET = 1_000_000;
export const MAX_AGENTS = 12;

export const CATEGORIES = [
  { id: "DATA_PROCESSING", label: "Data processing" },
  { id: "RESEARCH", label: "Research" },
  { id: "DESIGN", label: "Design" },
  { id: "MARKETING", label: "Marketing" },
  { id: "ENGINEERING", label: "Engineering" },
  { id: "LANGUAGE", label: "Language and writing" },
  { id: "GENERAL", label: "General" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c;
export const isCategory = (v: unknown): v is Category => CATEGORIES.some((c) => c.id === v);

export const TTL_OPTIONS = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "24 hours" },
  { hours: 168, label: "7 days" },
] as const;
export const ttlLabel = (h: number) => TTL_OPTIONS.find((t) => t.hours === h)?.label ?? `${h} hours`;

export type Agent = {
  id: string;
  name: string;
  parentId: string | null;
  task: string;
  category: Category;
  budget: number;
  expiresAt: number;
  status: "active" | "revoked";
  via: "voice" | "manual";
  createdAt: number;
};

export type Draft = {
  name?: string;
  task: string;
  category: Category;
  budget: number;
  parentId: string | null;
  ttlHours: number;
};

export const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export const isExpired = (a: Agent, now = Date.now()) => a.expiresAt <= now;
export const isLive = (a: Agent, now = Date.now()) => a.status === "active" && !isExpired(a, now);
export const find = (agents: Agent[], id: string | null) => agents.find((a) => a.id === id);
export const childrenOf = (agents: Agent[], id: string) => agents.filter((a) => a.parentId === id);

/** Budget already promised to helpers (revoked helpers give theirs back). */
export const allocated = (agents: Agent[], id: string) =>
  childrenOf(agents, id)
    .filter((c) => c.status === "active")
    .reduce((sum, c) => sum + c.budget, 0);

export const remaining = (agents: Agent[], a: Agent) => Math.max(0, a.budget - allocated(agents, a.id));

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

  if (draft.parentId) {
    const parent = find(agents, draft.parentId);
    if (!parent) return "I could not find that parent agent.";
    if (!isLive(parent, now)) return `${parent.name} is ${parent.status === "revoked" ? "revoked" : "expired"}, so it cannot have helpers.`;
    const left = remaining(agents, parent);
    if (draft.budget > left) return `${parent.name} only has ${money(left)} ${CURRENCY} left to give. A helper can never get more than that.`;
    if (draft.category !== parent.category) return `A helper must stay in its parent's category (${categoryLabel(parent.category)}).`;
  }
  return null;
}

export function nextName(agents: Agent[]) {
  const n = agents.length;
  return n < 26 ? `Agent ${String.fromCharCode(65 + n)}` : `Agent ${n + 1}`;
}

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
    expiresAt: parent ? Math.min(own, parent.expiresAt) : own,
    status: "active",
    via,
    createdAt: now,
  };
  return { agents: [...agents, agent], agent };
}

/** Revoking an agent revokes every helper under it. Its parent and siblings are untouched. */
export function revokeCascade(agents: Agent[], id: string): Agent[] {
  const gone = new Set([id, ...descendantIds(agents, id)]);
  return agents.map((a) => (gone.has(a.id) ? { ...a, status: "revoked" as const } : a));
}

const key = (address: string) => `pp_agents_v1_${address.toLowerCase()}`;

export function loadAgents(address: string): Agent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(address)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (a): a is Agent =>
          a &&
          typeof a.id === "string" &&
          typeof a.name === "string" &&
          typeof a.task === "string" &&
          isCategory(a.category) &&
          typeof a.budget === "number" &&
          typeof a.expiresAt === "number" &&
          (a.status === "active" || a.status === "revoked")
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
