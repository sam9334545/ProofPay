import { cleanRules, type Judgment } from "@/lib/seller-agent";
import { randomBytes, randomUUID } from "node:crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ANCHOR_CHAIN_ID, type Anchor } from "@/lib/anchor";
import { sendAnchor } from "@/lib/anchor-relay";
import { capsuleHash, capsuleJson, defaultVerifyingContract, isLegacyCapsule, newNonce, plainSummary, recoverSigner, toViem, typedDataFor, typedDataWithHash, verifyCapsule, type StoredCapsule, type WireTypedData } from "@/lib/capsule";
import { guardianKeyStatus, resolveContracts, signGuardianAttestation } from "@/lib/contract-relay";
import type { Candidate, Decision } from "@/lib/agent-brain";
import { decryptAgentKey, encryptAgentKey } from "@/lib/key-vault";
import { decisionCodeOf, purchaseIntentTypedData, registerAgentTypedData } from "@/lib/intents";
import { applyScopeDriftAdvisory, evaluateScopeDrift } from "@/lib/scope-drift-ai";
import { buildInvoice, type Invoice } from "@/lib/gst";
import { DISPUTE_RESPONSE_WINDOW_MS, createDisputeRecord, splitAmounts, strictPct } from "@/lib/court";
import {
  CATEGORIES,
  CURRENCY,
  categoryLabel,
  money,
  MAX_AGENTS,
  MAX_BUDGET,
  cleanText,
  createAgent,
  isCategory,
  isLive,
  normalizeCategory,
  remaining,
  revokeCascade,
  suspendAgent,
  unsuspendAgent,
  type Agent,
  type AgentRegistration,
  type Category,
  type Draft,
} from "@/lib/agents";
import type { Role, Session } from "@/lib/auth";
import {
  ACCEPT_WINDOW,
  HOUR,
  LOCKED,
  capsuleFields,
  MAX_DELIVERABLE_CHARS,
  checkDeliverable,
  guardianCheck,
  isFinal,
  canonical,
  makeEvent,
  mandateOf,
  releaseDeadline,
  reviewWindowMs,
  sha256,
  verifyChain,
  type Account,
  type Criteria,
  type EventRec,
  type Order,
  type OrderStatus,
  type Service,
} from "@/lib/market";
import { linkToLedger, rebuildLedger, verifyEventsSync, verifyLedger } from "@/lib/hashchain-sync";
import { allCategories, categoryStats, digest, normaliseQuery, opportunities, position, topSearches } from "@/lib/insights";
import { searchServices, SORTS, type Badge, type Params, type Sort } from "@/lib/search";
import { withDb, type Db, type OwnedAgent, type Signal } from "@/lib/market-store";
import { floorOf, negotiate, type Negotiation, NEGOTIATION_TTL_MS } from "@/lib/negotiate";

export type Res<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
const ok = <T,>(data: T): Res<T> => ({ ok: true, data });
const fail = (status: number, error: string): Res<never> => ({ ok: false, status, error });

const MAX_ORDERS_PER_OWNER = process.env.DEMO_MODE === "1" ? 500 : 60;
const MAX_SERVICES_PER_VENDOR = 12;

/* ------------------------------------------------------------ legacy cleanup */

/**
 * Older builds invented data: demo vendors with listings that answered by themselves, a fake buyer, and a made-up
 * market history. Nothing in the app creates those any more. This removes what is left from an existing store, once.
 * Orders are never deleted (they are part of the hash-chained record); open ones that depended on a demo
 * vendor are refunded through the normal path so no money stays locked.
 */
export function purgeMock(db: Db, now: number): boolean {
  const gone = new Set(db.accounts.filter((a) => a.demo).map((a) => a.address));
  const before = db.accounts.length + db.services.length + db.signals.length + db.agents.length;
  for (const o of db.orders) {
    if (!isFinal(o.status) && (gone.has(o.vendor) || gone.has(o.owner))) refund(db, o, "CANCELLED", now, "system", "This order was with a built-in demo account that no longer exists.");
  }
  db.accounts = db.accounts.filter((a) => !a.demo);
  db.services = db.services.filter((x) => !x.demo && !gone.has(x.vendor));
  db.signals = db.signals.filter((x) => !x.demo);
  db.agents = db.agents.filter((a) => !gone.has(a.owner));
  return before !== db.accounts.length + db.services.length + db.signals.length + db.agents.length || gone.size > 0;
}

/* --------------------------------------------------------------- helpers */

const event = (db: Db, o: Order, type: string, actor: EventRec["actor"], payload: EventRec["payload"], now: number) => {
  const prev = [...db.events].reverse().find((e) => e.orderId === o.id);
  const e = makeEvent(prev, o.id, type, actor, payload, now);
  db.ledger = linkToLedger(e, db.ledger);
  db.events.push(e);
  // Record where this order's chain ends, so deleting the newest events cannot go unnoticed.
  o.headHash = e.hash;
  o.eventCount = e.seq;
};

/** Keeps the signal list bounded. */
function record(db: Db, sig: Signal) {
  db.signals.push(sig);
  if (db.signals.length > 6000) db.signals.splice(0, db.signals.length - 6000);
}

/** Adopts events and orders written before heads and the ledger existed. Returns true if anything changed. */
export function ensureLedger(db: Db): boolean {
  let changed = false;
  if (db.events.some((e) => !e.ghash) || (db.events.length > 0 && !db.ledger)) {
    db.ledger = rebuildLedger(db.events);
    changed = true;
  }
  for (const o of db.orders) {
    if (o.headHash && o.eventCount) continue;
    const mine = db.events.filter((e) => e.orderId === o.id);
    if (mine.length) {
      o.headHash = mine[mine.length - 1].hash;
      o.eventCount = mine.length;
      changed = true;
    }
  }
  return changed;
}

/** Checks the whole record: the global ledger and every order's own chain. Used by tests and the health check. */
export function verifyAll(db: Db) {
  const ledger = verifyLedger(db.events, db.ledger);
  const bad: { orderId: string; reason: string | null }[] = [];
  for (const o of db.orders) {
    const mine = db.events.filter((e) => e.orderId === o.id);
    const r = verifyEventsSync(mine, { headHash: o.headHash ?? null, count: o.eventCount ?? null });
    if (!r.ok) bad.push({ orderId: o.id, reason: r.reason });
  }
  return { ok: ledger.ok && bad.length === 0, ledger, orders: bad };
};

export const ownerAgents = (db: Db, owner: string): Agent[] => db.agents.filter((a) => a.owner === owner);
const strip = (a: OwnedAgent): Agent => {
  const { owner: _owner, apiKeyHash: _key, ...rest } = a;
  void _owner;
  void _key;
  return rest;
};

function refund(db: Db, o: Order, status: OrderStatus, now: number, actor: EventRec["actor"], why: string) {
  const agent = db.agents.find((a) => a.id === o.agentId && a.owner === o.owner);
  if (agent) agent.spent = Math.max(0, (agent.spent ?? 0) - o.amount);
  o.status = status;
  o.closedAt = now;
  if (why) o.reason = why;
  event(db, o, status === "EXPIRED" ? "EXPIRED_REFUNDED" : "REFUNDED", actor, { amount: o.amount, reasonSha256: why ? sha256(why) : null }, now);
  queueMilestoneAnchor(db, o, status === "EXPIRED" ? "EXPIRED_REFUNDED" : "REFUNDED", now);
}

/** Queues an automatic milestone anchor job without duplicate (orderId, headHash) entries. */
export function queueMilestoneAnchor(db: Db, o: Order, milestone: string, now: number) {
  if (!o.headHash || !o.eventCount) return;
  const alreadyAnchored = o.anchors?.some((a) => a.headHash === o.headHash);
  const jobs = (db.anchorJobs ??= []);
  const alreadyQueued = jobs.some((j) => j.orderId === o.id && j.headHash === o.headHash && j.status !== "FAILED");
  if (alreadyAnchored || alreadyQueued) return;
  jobs.push({
    id: `aj_${randomUUID().slice(0, 10)}`,
    orderId: o.id,
    milestone,
    headHash: o.headHash,
    count: o.eventCount,
    status: "PENDING",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });
  o.anchorStatus = { state: "PENDING", attempts: 0, lastMilestone: milestone };
}

export type ClaimedAnchorJob = {
  jobId: string;
  claimToken: string;
  orderId: string;
  milestone: string;
  headHash: string;
  count: number;
  attempts: number;
};

export type AnchorExecutionOutcome = {
  claim: ClaimedAnchorJob;
  ok: boolean;
  tx?: string;
  block?: number;
  method?: "calldata" | "anchor-log";
  network?: "base-sepolia" | "local-evm";
  error?: string;
};

const ANCHOR_SENDING_STALE_MS = 60_000;

/** Stage A (inside short DB TX): reclaim stale SENDING jobs, dedup already-anchored hashes, claim jobs with unique token, and commit immediately. */
export function claimAnchorJobs(
  db: Db,
  orderId?: string,
  now = Date.now(),
  opts: { explicitRetry?: boolean; staleMs?: number; limit?: number } = {}
): { claims: ClaimedAnchorJob[]; touched: boolean } {
  const jobs = (db.anchorJobs ??= []);
  const staleMs = opts.staleMs ?? ANCHOR_SENDING_STALE_MS;
  const maxAttempts = opts.explicitRetry ? 10 : 3;
  const limit = opts.limit ?? 5;
  let touched = false;

  // Recover abandoned SENDING claims from interrupted workers.
  for (const job of jobs) {
    if (job.status === "SENDING" && now - (job.sendingStartedAt ?? job.updatedAt) >= staleMs) {
      job.status = job.attempts >= maxAttempts ? "FAILED" : "PENDING";
      delete job.claimToken;
      delete job.sendingStartedAt;
      if (job.status === "FAILED") job.lastError = "Previous anchor worker timed out while SENDING.";
      job.updatedAt = now;
      touched = true;
    }
  }

  const inFlightKeys = new Set(
    jobs.filter((j) => j.status === "SENDING").map((j) => `${j.orderId}:${j.headHash}`)
  );

  const claims: ClaimedAnchorJob[] = [];
  for (const job of jobs) {
    if (claims.length >= limit) break;
    if (orderId && job.orderId !== orderId) continue;
    const eligible = job.status === "PENDING" || (job.status === "FAILED" && job.attempts < maxAttempts);
    if (!eligible) continue;

    const dedupKey = `${job.orderId}:${job.headHash}`;
    if (inFlightKeys.has(dedupKey)) continue;

    const o = db.orders.find((x) => x.id === job.orderId);
    if (!o || !o.headHash || !o.eventCount) continue;

    const existingAnchor = o.anchors?.find((a) => a.headHash === job.headHash && a.count === job.count);
    if (existingAnchor) {
      job.status = "VERIFIED";
      job.tx = existingAnchor.tx;
      job.block = existingAnchor.block;
      delete job.lastError;
      job.updatedAt = now;
      o.anchorStatus = { state: "VERIFIED", attempts: job.attempts, lastMilestone: job.milestone };
      touched = true;
      continue;
    }

    const events = db.events.filter((e) => e.orderId === o.id);
    if (
      !verifyChain(events, { headHash: o.headHash, count: o.eventCount }) ||
      !verifyChain(events.slice(0, job.count), { headHash: job.headHash, count: job.count })
    ) {
      job.status = "FAILED";
      job.lastError = "Chain verification failed before anchor.";
      job.updatedAt = now;
      o.anchorStatus = { state: "FAILED", attempts: job.attempts, lastMilestone: job.milestone, lastError: job.lastError };
      touched = true;
      continue;
    }

    const claimToken = randomUUID();
    job.status = "SENDING";
    job.claimToken = claimToken;
    job.sendingStartedAt = now;
    job.attempts += 1;
    job.updatedAt = now;
    o.anchorStatus = { state: "PENDING", attempts: job.attempts, lastMilestone: job.milestone };
    inFlightKeys.add(dedupKey);
    touched = true;
    claims.push({
      jobId: job.id,
      claimToken,
      orderId: o.id,
      milestone: job.milestone,
      headHash: job.headHash,
      count: job.count,
      attempts: job.attempts,
    });
  }

  return { claims, touched };
}

/** Stage B (OUTSIDE any database lock or transaction): submit claimed anchor payloads over RPC. */
export async function executeClaimedAnchors(
  claims: ClaimedAnchorJob[],
  sender: typeof sendAnchor = sendAnchor
): Promise<AnchorExecutionOutcome[]> {
  return Promise.all(
    claims.map(async (claim) => {
      try {
        const sent = await sender(claim.orderId, claim.headHash, claim.count);
        return {
          claim,
          ok: true as const,
          tx: sent.tx,
          block: sent.block,
          method: sent.method,
          network: sent.network,
        };
      } catch (e) {
        return {
          claim,
          ok: false as const,
          error: e instanceof Error ? e.message : "Anchor RPC failed.",
        };
      }
    })
  );
}

/** Stage C (inside a fresh short DB TX): verify matching claimToken, persist tx/status idempotently. */
export function commitAnchorResults(db: Db, outcomes: AnchorExecutionOutcome[], now = Date.now()): boolean {
  const jobs = (db.anchorJobs ??= []);
  let changed = false;
  for (const out of outcomes) {
    const job = jobs.find((j) => j.id === out.claim.jobId);
    if (!job || job.status !== "SENDING" || job.claimToken !== out.claim.claimToken) {
      // Stale/reclaimed claim — do not clobber newer state.
      continue;
    }
    const o = db.orders.find((x) => x.id === out.claim.orderId);
    delete job.claimToken;
    delete job.sendingStartedAt;
    job.updatedAt = now;
    changed = true;

    if (!o) {
      job.status = "FAILED";
      job.lastError = "Order no longer exists.";
      continue;
    }

    const alreadyAnchored = o.anchors?.find((a) => a.headHash === out.claim.headHash && a.count === out.claim.count);
    if (alreadyAnchored) {
      job.status = "VERIFIED";
      job.tx = alreadyAnchored.tx;
      job.block = alreadyAnchored.block;
      delete job.lastError;
      o.anchorStatus = { state: "VERIFIED", attempts: job.attempts, lastMilestone: out.claim.milestone };
      continue;
    }

    if (out.ok && out.tx) {
      (o.anchors ??= []).push({
        tx: out.tx,
        ...(out.block ? { block: out.block } : {}),
        headHash: out.claim.headHash,
        count: out.claim.count,
        at: now,
        chainId: ANCHOR_CHAIN_ID,
        milestone: out.claim.milestone,
        method: out.method,
        network: out.network,
      });
      if (o.anchors.length > 20) o.anchors = o.anchors.slice(-20);
      job.status = "VERIFIED";
      job.tx = out.tx;
      job.block = out.block;
      delete job.lastError;
      o.anchorStatus = { state: "VERIFIED", attempts: job.attempts, lastMilestone: out.claim.milestone };
    } else {
      const msg = out.error || "Anchor failed.";
      job.status = "FAILED";
      job.lastError = msg;
      o.anchorStatus = { state: "FAILED", attempts: job.attempts, lastMilestone: out.claim.milestone, lastError: msg };
    }
  }
  return changed;
}

/** 3-stage anchor runner using withDb so no DB lock is ever held during RPC calls. */
export async function processAnchorQueue(
  orderId?: string,
  opts: { explicitRetry?: boolean; sender?: typeof sendAnchor; staleMs?: number } = {}
): Promise<boolean> {
  const { claims } = await withDb((db, touch) => {
    const res = claimAnchorJobs(db, orderId, Date.now(), opts);
    if (res.touched) touch();
    return res;
  });
  if (claims.length === 0) return false;
  const outcomes = await executeClaimedAnchors(claims, opts.sender);
  return withDb((db, touch) => {
    const changed = commitAnchorResults(db, outcomes, Date.now());
    if (changed) touch();
    return changed;
  });
}

/** Unit-test convenience wrapper operating sequentially on an in-memory Db instance. */
export async function processAnchorJobs(
  db: Db,
  orderId?: string,
  now = Date.now(),
  sender: typeof sendAnchor = sendAnchor
): Promise<boolean> {
  const { claims, touched } = claimAnchorJobs(db, orderId, now);
  if (claims.length === 0) return touched;
  const outcomes = await executeClaimedAnchors(claims, sender);
  return commitAnchorResults(db, outcomes, now) || touched;
}

/** Time-based rules, applied whenever data is read: orders nobody answered or delivered expire and refund. */
export function advance(db: Db, now: number): boolean {
  let changed = false;
  for (const n of db.negotiations) {
    if ((n.status === "AGREED" || n.status === "ESCALATED" || n.status === "QUESTIONS") && now > n.expiresAt) {
      n.status = "EXPIRED";
      changed = true;
    }
  }
  for (const o of db.orders) {
    if (isFinal(o.status)) continue;
    if (o.status === "PENDING" && o.acceptBy && now > o.acceptBy) {
      refund(db, o, "EXPIRED", now, "system", "The vendor did not answer in time.");
      changed = true;
    } else if ((o.status === "ACCEPTED" || o.status === "REJECTED") && o.deliverBy && now > o.deliverBy) {
      refund(db, o, "EXPIRED", now, "system", "The vendor did not deliver in time.");
      changed = true;
    } else if (o.status === "SUBMITTED") {
      const due = releaseDeadline(o);
      if (due !== null && now > due) {
        // Payment promise: a silent owner cannot keep a vendor waiting. Only a delivery that passed its checks is paid automatically.
        if (o.deliverable?.checks.every((c) => c.ok)) {
          o.status = "RELEASED";
          o.closedAt = now;
          o.autoReleased = true;
          delete o.releaseHeld;
          event(db, o, "PAYMENT_RELEASED", "system", { amount: o.amount, deliverable: o.deliverable?.sha256 ?? null, auto: true, reason: "review window ended" }, now);
          queueMilestoneAnchor(db, o, "PAYMENT_RELEASED", now);
          record(db, { at: now, type: "paid", category: o.category, amount: o.amount, vendor: o.vendor });
          changed = true;
        } else if (!o.releaseHeld) {
          o.releaseHeld = true; // failed checks: keep the money still, tell both sides, let the owner or Court decide
          changed = true;
        }
      }
    }
  }
  return changed;
}

/* -------------------------------------------------------------- accounts */

export const getAccount = (db: Db, s: Session) => db.accounts.find((a) => a.address === s.address && a.role === s.role) ?? null;

export function createAccount(db: Db, s: Session, input: { org?: string; contact?: string; gst?: string; category?: string }, now: number): Res<Account> {
  if (getAccount(db, s)) return fail(409, "You already have an account.");
  const org = cleanText(input.org ?? "", 60);
  const contact = cleanText(input.contact ?? "", 60);
  if (!org || !contact) return fail(400, "Please fill in your business name and your name.");
  const gst = cleanText(input.gst ?? "", 15).toUpperCase();
  const account: Account = {
    address: s.address,
    role: s.role,
    org,
    contact,
    ...(gst ? { gst } : {}),
    ...(s.role === "vendor" && isCategory(input.category) ? { category: input.category } : {}),
    ...(s.role === "vendor" && db.logins?.some((l) => l.address === s.address.toLowerCase()) ? { needsVerify: true } : {}),
    createdAt: now,
  };
  db.accounts.push(account);
  return ok(account);
}

/* ---------------------------------------------------------------- agents */

function ensureAgentWallet(db: Db, agent: OwnedAgent): string {
  db.agentKeys ??= {};
  if (agent.agentWallet && db.agentKeys[agent.id]) {
    // Validate existing key is encrypted (or fails closed if vault secret unavailable).
    decryptAgentKey(db.agentKeys[agent.id]);
    return agent.agentWallet;
  }
  const pk = generatePrivateKey();
  const addr = privateKeyToAccount(pk).address.toLowerCase();
  agent.agentWallet = addr;
  db.agentKeys[agent.id] = encryptAgentKey(pk);
  return addr;
}

export const listAgents = (db: Db, owner: string) => ownerAgents(db, owner);

export function addAgent(db: Db, owner: string, draft: Draft, via: Agent["via"], now: number): Res<Agent> {
  if (db.killSwitch?.[owner]?.paused) {
    return fail(409, "Your emergency kill switch is active. Resume your account before creating new agents.");
  }
  const normCat = normalizeCategory(draft.category) ?? draft.category;
  const res = createAgent(ownerAgents(db, owner), { ...draft, category: normCat }, via, now);
  if ("error" in res) return fail(400, res.error);
  const owned: OwnedAgent = { ...res.agent, owner };
  ensureAgentWallet(db, owned);
  db.agents.push(owned);
  return ok(strip(owned));
}

export function revokeAgent(db: Db, owner: string, id: string, now = Date.now()): Res<Agent[]> {
  const mine = ownerAgents(db, owner);
  if (!mine.some((a) => a.id === id)) return fail(404, "Agent not found.");
  const next = revokeCascade(mine, id, now);
  for (const a of next) {
    const stored = db.agents.find((x) => x.id === a.id && x.owner === owner);
    if (stored) {
      stored.status = a.status;
      if (a.revokedAt) stored.revokedAt = a.revokedAt;
    }
  }
  // Kill switch: an agent that is switched off cannot have deals waiting.
  const off = new Set(db.agents.filter((a) => a.owner === owner && a.status !== "active").map((a) => a.id));
  for (const n of db.negotiations) if (n.owner === owner && off.has(n.agentId) && (n.status === "AGREED" || n.status === "ESCALATED" || n.status === "QUESTIONS")) n.status = "CANCELLED";
  return ok(ownerAgents(db, owner));
}

export function suspendOrResumeAgent(
  db: Db,
  owner: string,
  id: string,
  action: "suspend" | "resume",
  reason: string | undefined,
  now = Date.now()
): Res<Agent[]> {
  const mine = ownerAgents(db, owner);
  const target = mine.find((a) => a.id === id);
  if (!target) return fail(404, "Agent not found.");
  if (target.status === "revoked") return fail(409, "Revoked agents cannot be paused or resumed.");
  if (action === "resume" && db.killSwitch?.[owner]?.paused) {
    return fail(409, "Resume the account emergency kill switch before unpausing individual agents.");
  }
  const next = action === "suspend" ? suspendAgent(mine, id, now, reason) : unsuspendAgent(mine, id);
  for (const a of next) {
    const stored = db.agents.find((x) => x.id === a.id && x.owner === owner);
    if (stored) {
      stored.status = a.status;
      if (a.suspendedAt !== undefined) stored.suspendedAt = a.suspendedAt;
      else delete stored.suspendedAt;
      if (a.suspendedReason !== undefined) stored.suspendedReason = a.suspendedReason;
      else delete stored.suspendedReason;
    }
  }
  return ok(ownerAgents(db, owner));
}

export function resetAgents(db: Db, owner: string): Res<Agent[]> {
  const open = db.orders.some((o) => o.owner === owner && LOCKED.includes(o.status));
  if (open) return fail(409, "Finish or cancel your open orders first.");
  db.agents = db.agents.filter((a) => a.owner !== owner);
  return ok([]);
}

/** One-time move of agents that were saved in the browser before the server kept them. */
export function importAgents(db: Db, owner: string, raw: unknown, now: number): Res<Agent[]> {
  if (ownerAgents(db, owner).length > 0 || !Array.isArray(raw)) return ok(ownerAgents(db, owner));
  const clean: OwnedAgent[] = [];
  for (const r of raw.slice(0, MAX_AGENTS)) {
    const a = r as Partial<Agent>;
    if (!a || typeof a.id !== "string" || !isCategory(a.category) || typeof a.budget !== "number") continue;
    clean.push({
      id: a.id.slice(0, 40),
      name: cleanText(String(a.name ?? "Agent"), 30) || "Agent",
      parentId: typeof a.parentId === "string" ? a.parentId.slice(0, 40) : null,
      task: cleanText(String(a.task ?? ""), 120),
      category: a.category,
      budget: Math.min(MAX_BUDGET, Math.max(0, a.budget)),
      spent: 0,
      expiresAt: typeof a.expiresAt === "number" ? a.expiresAt : now,
      status: a.status === "revoked" ? "revoked" : "active",
      via: a.via === "voice" ? "voice" : "manual",
      createdAt: typeof a.createdAt === "number" ? a.createdAt : now,
      owner,
    });
  }
  const ids = new Set(clean.map((a) => a.id));
  for (const a of clean) if (a.parentId && !ids.has(a.parentId)) a.parentId = null;
  db.agents.push(...clean);
  return ok(ownerAgents(db, owner));
}

/* -------------------------------------------------------------- services */

export const listServices = (db: Db, filter: { category?: string; vendor?: string }) =>
  db.services.filter((s) => (!filter.category || s.category === filter.category) && (!filter.vendor || s.vendor === filter.vendor));

export function saveService(
  db: Db,
  vendor: Account,
  input: { id?: string; title?: string; description?: string; category?: string; price?: number; turnaroundHours?: number; active?: boolean; agentBacked?: boolean; floorPrice?: number | null; autoNegotiate?: boolean; questions?: unknown; agent?: unknown },
  now: number
): Res<Service> {
  const title = cleanText(input.title ?? "", 60);
  const description = cleanText(input.description ?? "", 300);
  if (title.length < 3) return fail(400, "Give the service a name (at least 3 letters).");
  const normCat = normalizeCategory(input.category);
  if (!normCat || !CATEGORIES.some((c) => c.id === normCat)) return fail(400, "Pick a category.");
  const price = Number(input.price);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_BUDGET) return fail(400, "Enter a price above zero.");
  const turnaroundHours = Math.round(Number(input.turnaroundHours));
  if (!Number.isFinite(turnaroundHours) || turnaroundHours < 1 || turnaroundHours > 168) return fail(400, "Turnaround must be 1 to 168 hours.");
  const active = input.active !== false;
  const agentBacked = input.agentBacked === true;
  // The floor is private and may not exceed the asking price. Empty means "not negotiable".
  const rawFloor = input.floorPrice === null || input.floorPrice === undefined || (input.floorPrice as unknown) === "" ? undefined : Number(input.floorPrice);
  if (rawFloor !== undefined && (!Number.isFinite(rawFloor) || rawFloor <= 0 || rawFloor > price)) return fail(400, "The lowest price you will take must be above zero and not above your asking price.");
  const floorPrice = rawFloor === undefined ? undefined : Math.round(rawFloor * 100) / 100;
  const autoNegotiate = input.autoNegotiate !== false;
  const questions = (Array.isArray(input.questions) ? input.questions : []).map((q) => cleanText(String(q ?? ""), 100)).filter((q) => q.length >= 5).slice(0, 2);

  const rules = input.agent === undefined ? undefined : cleanRules(input.agent);

  if (input.id) {
    const existing = db.services.find((s) => s.id === input.id && s.vendor === vendor.address);
    if (!existing) return fail(404, "Service not found.");
    Object.assign(existing, { title, description, category: normCat, price: Math.round(price * 100) / 100, turnaroundHours, active, ...(input.agentBacked !== undefined ? { agentBacked } : {}), floorPrice, autoNegotiate, questions, ...(rules ? { agent: rules } : {}) });
    return ok(existing);
  }
  if (db.services.filter((s) => s.vendor === vendor.address).length >= MAX_SERVICES_PER_VENDOR) return fail(409, "That is the most services this demo holds.");
  const svc: Service = { id: `sv_${randomUUID().slice(0, 8)}`, vendor: vendor.address, vendorName: vendor.org, title, description, category: normCat, price: Math.round(price * 100) / 100, turnaroundHours, active, ...(agentBacked ? { agentBacked: true } : {}), createdAt: now, ...(floorPrice !== undefined ? { floorPrice, autoNegotiate, ...(rules ? { agent: rules } : {}) } : {}), ...(questions.length ? { questions } : {}) };
  db.services.push(svc);
  return ok(svc);
}

/* ---------------------------------------------------------------- orders */

const FORMATS = ["any", "csv", "json", "txt"] as const;

function parseCriteria(raw: unknown): Criteria {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Criteria>;
  const format = FORMATS.find((f) => f === r.format) ?? "any";
  const minChars = Math.min(100_000, Math.max(0, Math.round(Number(r.minChars) || 0)));
  return { format, minChars, notes: cleanText(String(r.notes ?? ""), 200) };
}

function newOrder(db: Db, owner: Account, agent: Agent, svc: Service, amount: number, task: string, criteria: Criteria, now: number, negotiation?: { id: string; floor: number }): Order {
  const mine = ownerAgents(db, owner.address);
  const left = remaining(mine, agent);
  const verdict = guardianCheck({
    agent,
    owner: owner.address,
    left,
    service: svc,
    amount,
    now,
    floor: negotiation?.floor,
    killSwitchPaused: !!db.killSwitch?.[owner.address]?.paused,
    agents: mine,
  });
  const order: Order = {
    id: `or_${randomUUID().slice(0, 10)}`,
    owner: owner.address,
    ownerOrg: owner.org,
    agentId: agent.id,
    agentName: agent.name,
    vendor: svc.vendor,
    vendorName: svc.vendorName,
    serviceId: svc.id,
    serviceTitle: svc.title,
    category: svc.category,
    task,
    amount: Math.round(amount * 100) / 100,
    criteria,
    status: verdict.decision === "BLOCK" ? "BLOCKED" : "PROPOSED",
    verdict,
    mandate: mandateOf(agent, owner.address, left),
    createdAt: now,
    revisions: 0,
    ...(negotiation ? { negotiation } : {}),
  };
  db.orders.push(order);
  // The market learns what people want. Personal details never feed it.
  record(db, { at: now, type: "demand", category: svc.category, amount: order.amount, format: criteria.format, minChars: criteria.minChars });
  event(db, order, "GUARDIAN_DECISION", "guardian", { decision: verdict.decision, failedChecks: verdict.checks.filter((c) => !c.ok).map((c) => c.id).join("|") || null, amount: order.amount }, now);
  return order;
}

export function proposeOrder(db: Db, s: Session, input: { agentId?: string; serviceId?: string; amount?: number; task?: string; criteria?: unknown; negotiationId?: string }, now: number): Res<Order> {
  const owner = getAccount(db, s);
  if (!owner) return fail(403, "Create your owner account first.");
  const agent = ownerAgents(db, s.address).find((a) => a.id === input.agentId);
  const svc = db.services.find((x) => x.id === input.serviceId);
  if (!agent) return fail(404, "Pick one of your agents.");
  if (!svc) return fail(404, "That service no longer exists.");
  if (db.orders.filter((o) => o.owner === s.address).length >= MAX_ORDERS_PER_OWNER) return fail(409, "That is the most orders this demo holds.");
  const task = cleanText(input.task ?? "", 200) || cleanText(svc.title, 200);
  if (input.negotiationId) {
    // The price comes from the stored deal, never from the request.
    const neg = db.negotiations.find((n) => n.id === input.negotiationId && n.owner === s.address);
    if (!neg) return fail(404, "That negotiation was not found.");
    if (neg.status !== "AGREED" || !neg.chosen) return fail(409, "That negotiation has no agreed deal to order.");
    if (now > neg.expiresAt) return fail(409, "That deal has expired. Negotiate again.");
    if (neg.agentId !== agent.id || neg.chosen.serviceId !== svc.id) return fail(409, "This order does not match the agreed deal.");
    if (svc.floorPrice === undefined || neg.chosen.price < svc.floorPrice) return fail(409, "The vendor's terms changed. Negotiate again.");
    const order = newOrder(db, owner, agent, svc, neg.chosen.price, task, parseCriteria(input.criteria), now, { id: neg.id, floor: neg.chosen.price });
    neg.status = "ORDERED";
    neg.orderId = order.id;
    event(db, order, "NEGOTIATION_AGREED", "system", { negotiation: neg.id, transcript: neg.chosen.transcriptHash, price: neg.chosen.price, asked: svc.price }, now);
    return ok(order);
  }
  return ok(newOrder(db, owner, agent, svc, Number(input.amount), task, parseCriteria(input.criteria), now));
}

/* ---- The seller's agent, and moving on when it says no ---- */

/** A new paid order reaches the seller's agent: it takes it when free and turns it down when full. */
export function sellerAgentAnswer(db: Db, orderId: string, now: number): void {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o || o.status !== "PENDING") return;
  const svc = db.services.find((x) => x.id === o.serviceId);
  if (!svc || svc.autoNegotiate === false || svc.agent?.orders === "manual") return;
  if (!svc.agent && !(process.env.DEMO_MODE === "1" && svc.demo)) return;
  const vendor: Session = { address: o.vendor, role: "vendor" };
  if (svc.agent?.busy === "busy") actOnOrder(db, vendor, o.id, "decline", { reason: "Our order book is full right now." }, now);
  else actOnOrder(db, vendor, o.id, "accept", {}, now);
}

/** After a no, an autonomous agent orders from the next seller it had already agreed a price with. */
export function passToNextSeller(db: Db, declined: Order, now: number): Order | null {
  const neg = declined.negotiation ? db.negotiations.find((n) => n.id === declined.negotiation!.id) : undefined;
  if (!neg?.auto || neg.orderId !== declined.id) return null;
  neg.tried = [...(neg.tried ?? []), declined.serviceId];
  const next = neg.threads
    .filter((t) => t.state === "AGREED" && t.price !== undefined && !neg.tried!.includes(t.serviceId))
    .sort((a, b) => a.price! - b.price!)[0];
  if (!next) return null;
  neg.chosen = { serviceId: next.serviceId, vendor: next.vendor, price: next.price!, floor: next.price!, transcriptHash: next.rounds[next.rounds.length - 1].hash };
  neg.status = "AGREED";
  neg.expiresAt = now + NEGOTIATION_TTL_MS;
  const owner: Session = { address: declined.owner, role: "owner" };
  const made = proposeOrder(db, owner, { agentId: declined.agentId, serviceId: next.serviceId, negotiationId: neg.id, task: declined.task }, now);
  if (!made.ok || made.data.verdict.decision !== "APPROVE") return null;
  if (!actOnOrder(db, owner, made.data.id, "fund", {}, now).ok) return null;
  sellerAgentAnswer(db, made.data.id, now);
  return made.data;
}

/* ---- Agents that decide for themselves ---- */

/** What an agent may choose from: listings in its own category that fit what it can still spend. */
export function shopContext(db: Db, s: Session, agentId: string, now: number, job?: string): Res<{ agent: Agent; free: number; results: Candidate[] }> {
  const all = ownerAgents(db, s.address);
  const agent = all.find((a) => a.id === agentId);
  if (!agent) return fail(404, "Pick one of your agents.");
  if (!isLive(agent, now)) return fail(409, "This agent is stopped or has expired.");
  if (!agent.capsule) return fail(409, "Sign this agent's limits first, then it can shop.");
  const free = remaining(all, agent);
  const pool = db.services.filter((x) => x.vendor !== s.address && x.active);
  const results = searchServices(pool, vendorBadges(db), parseSearch({ q: job || agent.task, category: agent.category, max: free }));
  return ok({ agent, free, results });
}

/** The agent's own decision, turned into a purchase proposal. The Guardian checks it exactly like any other. */
export function placeAgentOrder(db: Db, s: Session, agentId: string, d: Pick<Decision, "serviceId" | "amount" | "task" | "reason"> & { source: string; via: "dashboard" | "api" }, now: number): Res<Order> {
  const r = proposeOrder(db, s, { agentId, serviceId: d.serviceId, amount: d.amount, task: d.task }, now);
  if (r.ok) event(db, r.data, "AGENT_DECIDED", "system", { agent: agentId, reason: cleanText(d.reason, 240), source: d.source, via: d.via }, now);
  return r;
}

/** Makes (or replaces) the key an outside agent program uses to act as this agent. Shown once. */
export function mintAgentKey(db: Db, s: Session, agentId: string, now: number): Res<{ key: string }> {
  const agent = ownerAgents(db, s.address).find((a) => a.id === agentId);
  if (!agent) return fail(404, "Pick one of your agents.");
  if (!isLive(agent, now)) return fail(409, "This agent is stopped or has expired.");
  const key = `pp_agent_${randomBytes(24).toString("base64url")}`;
  agent.apiKeyHash = sha256(key);
  agent.apiKeyAt = now;
  return ok({ key });
}

/** Finds the live agent a key belongs to. Revoked, paused and expired agents lose access at once. */
export function agentForKey(db: Db, key: string, now: number): OwnedAgent | null {
  if (!key.startsWith("pp_agent_") || key.length > 120) return null;
  const hash = sha256(key);
  const a = db.agents.find((x) => x.apiKeyHash === hash);
  return a && isLive(a, now) ? a : null;
}

const mine = (o: Order, s: Session) => (s.role === "owner" ? o.owner === s.address : o.vendor === s.address);

function find(db: Db, s: Session, id: string): Order | null {
  const o = db.orders.find((x) => x.id === id);
  if (!o || !mine(o, s)) return null;
  // Vendors never see a purchase that was blocked or not yet funded.
  if (s.role === "vendor" && (o.status === "BLOCKED" || o.status === "PROPOSED" || (o.status === "CANCELLED" && !o.fundedAt))) return null;
  return o;
}

export async function enrichOrderAsync(db: Db, ownerAddress: string, order: Order, now: number): Promise<void> {
  const agent = db.agents.find((a) => a.id === order.agentId && a.owner === ownerAddress);
  const svc = db.services.find((s) => s.id === order.serviceId);
  if (!agent || !svc) return;

  // 1. Optional AI scope-drift advisory (may only escalate APPROVE -> REVIEW/BLOCK; never weakens BLOCK).
  const adv = await evaluateScopeDrift(agent, svc, order.task);
  const nextVerdict = applyScopeDriftAdvisory(order.verdict, adv);
  const escalated = nextVerdict.decision !== order.verdict.decision;
  order.verdict = nextVerdict;
  if (nextVerdict.decision === "BLOCK" && order.status !== "BLOCKED") {
    order.status = "BLOCKED";
  }
  if (escalated) {
    event(db, order, "AI_SCOPE_ADVISORY", "guardian", { drift: adv.drift, escalatedTo: nextVerdict.decision, source: adv.source }, now);
  }

  // 2. Agent-signed PurchaseIntent + Guardian EIP-712 attestation (only when agent has an encrypted key & signed capsule).
  const keyEntry = db.agentKeys?.[agent.id];
  if (agent.agentWallet && keyEntry && agent.capsule?.hash) {
    const pk = decryptAgentKey(keyEntry);
    const cfg = resolveContracts();
    const deadlineSec = Math.floor(now / 1000) + 24 * 3600;
    const intentNonce = newNonce();
    const intentTd = purchaseIntentTypedData({
      missionId: agent.capsule.hash,
      agentWallet: agent.agentWallet,
      vendor: svc.vendor,
      amountCents: BigInt(Math.round(order.amount * 100)),
      category: svc.category,
      task: order.task,
      nonce: intentNonce,
      deadlineSec,
      verifyingContract: cfg.ProofPayEscrow,
    });
    const agentAccount = privateKeyToAccount(pk);
    const agentSig = await agentAccount.signTypedData(toViem(intentTd) as Parameters<typeof agentAccount.signTypedData>[0]);
    order.intent = {
      missionId: intentTd.message.missionId,
      agentWallet: intentTd.message.agentWallet,
      vendor: intentTd.message.vendor,
      amountCents: intentTd.message.amountCents,
      category: intentTd.message.category,
      taskHash: intentTd.message.taskHash,
      nonce: intentTd.message.nonce,
      deadline: intentTd.message.deadline,
      signature: agentSig,
    };

    const gStatus = guardianKeyStatus();
    if (!gStatus.ok) {
      order.verdict.advisories = [...(order.verdict.advisories ?? []), gStatus.reason];
      return;
    }

    const gNonce = newNonce();
    const validUntilSec = Math.floor(now / 1000) + 3600;
    const att = await signGuardianAttestation({
      intent: intentTd.message,
      decision: order.verdict.decision,
      validUntilSec,
      guardianNonce: gNonce,
      verifyingContract: cfg.ProofPayEscrow,
    });
    order.attestation = {
      intentHash: att.attestation.intentHash,
      missionId: att.attestation.missionId,
      decision: decisionCodeOf(order.verdict.decision),
      validUntil: att.attestation.validUntil,
      guardianNonce: att.attestation.guardianNonce,
      signature: att.signature,
      signer: att.signer,
    };
  }
}

export type Action =
  | "fund"
  | "cancel"
  | "accept"
  | "decline"
  | "submit"
  | "release"
  | "reject"
  | "dispute"
  | "dispute_respond"
  | "dispute_resolve"
  | "message";

export function actOnOrder(
  db: Db,
  s: Session,
  id: string,
  action: Action,
  body: {
    reason?: string;
    name?: string;
    text?: string;
    confirm?: boolean;
    vendorPct?: number;
    rationale?: string;
    resolvedBy?: string;
  },
  now: number
): Res<Order> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  const ownerOnly: Action[] = ["fund", "cancel", "release", "reject", "dispute_resolve"];
  const bothSides: Action[] = ["dispute", "dispute_respond", "message"];
  if (!bothSides.includes(action) && ownerOnly.includes(action) !== (s.role === "owner")) {
    return fail(403, "That action is for the other side of the order.");
  }
  const reason = cleanText(body.reason ?? "", 200);

  switch (action) {
    case "fund": {
      if (o.status !== "PROPOSED") return fail(409, "This order is not waiting to be funded.");
      const agent = db.agents.find((a) => a.id === o.agentId && a.owner === o.owner);
      const svc = db.services.find((x) => x.id === o.serviceId);
      if (!agent || !svc) return fail(404, "The agent or service is gone.");
      const mine = ownerAgents(db, o.owner);
      const left = remaining(mine, agent);
      const verdict = guardianCheck({
        agent,
        owner: o.owner,
        left,
        service: svc,
        amount: o.amount,
        now,
        floor: o.negotiation?.floor,
        killSwitchPaused: !!db.killSwitch?.[o.owner]?.paused,
        agents: mine,
      });
      // Never let a re-check relax an AI escalation from proposal time.
      if (o.verdict.aiAdvisory && o.verdict.decision === "BLOCK" && verdict.decision !== "BLOCK") {
        o.verdict = { ...verdict, decision: "BLOCK", reasons: o.verdict.reasons, aiAdvisory: o.verdict.aiAdvisory };
      } else {
        o.verdict = o.verdict.aiAdvisory ? applyScopeDriftAdvisory(verdict, o.verdict.aiAdvisory) : verdict;
      }
      if (o.verdict.decision === "BLOCK") {
        o.status = "BLOCKED";
        event(db, o, "GUARDIAN_DECISION", "guardian", { decision: "BLOCK", failedChecks: o.verdict.checks.filter((c) => !c.ok).map((c) => c.id).join("|"), at: "funding" }, now);
        return fail(409, o.verdict.reasons[0] ?? "Blocked by the Guardian.");
      }
      if (o.verdict.decision === "REVIEW" && !body.confirm) return fail(409, `${o.verdict.reasons[0]} Confirm to go ahead.`);
      agent.spent = (agent.spent ?? 0) + o.amount;
      o.mandate = mandateOf(agent, o.owner, left);
      o.status = "PENDING";
      o.fundedAt = now;
      o.acceptBy = now + ACCEPT_WINDOW;
      event(db, o, "ESCROW_FUNDED", "owner", { amount: o.amount, ...(o.verdict.decision === "REVIEW" ? { approvedByOwner: true } : {}) }, now);
      queueMilestoneAnchor(db, o, "ESCROW_FUNDED", now);
      return ok(o);
    }
    case "cancel": {
      if (o.status === "PROPOSED") {
        o.status = "CANCELLED";
        o.closedAt = now;
        event(db, o, "CANCELLED", "owner", {}, now);
        return ok(o);
      }
      if (o.status === "PENDING") {
        refund(db, o, "CANCELLED", now, "owner", reason || "Cancelled by the owner.");
        return ok(o);
      }
      return fail(409, "You can only cancel before the vendor accepts.");
    }
    case "accept": {
      if (o.status !== "PENDING") return fail(409, "This request is not waiting for an answer.");
      const svc = db.services.find((x) => x.id === o.serviceId);
      o.status = "ACCEPTED";
      o.acceptedAt = now;
      o.deliverBy = now + (svc?.turnaroundHours ?? 24) * HOUR;
      event(db, o, "VENDOR_ACCEPTED", "vendor", {}, now);
      return ok(o);
    }
    case "decline": {
      if (!["PENDING", "ACCEPTED", "REJECTED"].includes(o.status)) return fail(409, "This order cannot be declined now.");
      if (!reason) return fail(400, "Please give a reason.");
      refund(db, o, "DECLINED", now, "vendor", reason);
      passToNextSeller(db, o, now);
      return ok(o);
    }
    case "submit": {
      if (o.status !== "ACCEPTED" && o.status !== "REJECTED") return fail(409, "You can deliver once you have accepted the request.");
      const text = String(body.text ?? "");
      if (text.length > MAX_DELIVERABLE_CHARS) return fail(413, "That file is too large for this demo (200 KB).");
      const name = cleanText(body.name ?? "delivery.txt", 80) || "delivery.txt";
      const checks = checkDeliverable(name, text, o.criteria);
      if (!checks.find((c) => c.id === "NOT_EMPTY")?.ok) return fail(400, "The delivery is empty.");
      o.deliverable = { name, size: text.length, sha256: sha256(text), text, submittedAt: now, checks };
      o.submittedAt = now;
      o.status = "SUBMITTED";
      o.releaseBy = now + reviewWindowMs();
      delete o.releaseHeld;
      event(db, o, "DELIVERED", "vendor", { sha256: o.deliverable.sha256, size: text.length, passed: checks.every((c) => c.ok), releaseBy: o.releaseBy }, now);
      queueMilestoneAnchor(db, o, "DELIVERED", now);
      return ok(o);
    }
    case "release": {
      if (o.status !== "SUBMITTED") return fail(409, "There is nothing delivered to pay for yet.");
      o.status = "RELEASED";
      o.closedAt = now;
      event(db, o, "PAYMENT_RELEASED", "owner", { amount: o.amount, deliverable: o.deliverable?.sha256 ?? null }, now);
      queueMilestoneAnchor(db, o, "PAYMENT_RELEASED", now);
      record(db, { at: now, type: "paid", category: o.category, amount: o.amount, vendor: o.vendor });
      return ok(o);
    }
    case "reject": {
      if (o.status !== "SUBMITTED") return fail(409, "There is nothing delivered to reject.");
      if (!reason) return fail(400, "Please tell the vendor why.");
      if (o.revisions < 1) {
        o.revisions += 1;
        o.status = "REJECTED";
        delete o.releaseBy;
        delete o.releaseHeld;
        o.reason = reason;
        const svc = db.services.find((x) => x.id === o.serviceId);
        o.deliverBy = now + Math.max(12, svc?.turnaroundHours ?? 12) * HOUR;
        event(db, o, "DELIVERY_REJECTED", "owner", { reasonSha256: sha256(reason) }, now);
      } else {
        refund(db, o, "REFUNDED", now, "owner", reason);
      }
      return ok(o);
    }
    case "dispute": {
      if (!["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED"].includes(o.status)) {
        return fail(409, "Only funded or delivered escrows can enter Negotiation Court.");
      }
      if (body.vendorPct !== undefined && strictPct(body.vendorPct) === null) {
        return fail(400, "vendorPct must be a valid percentage between 0 and 100.");
      }
      if (!reason && !body.text) return fail(400, "Explain the reason or claim for Negotiation Court.");
      const claim = reason || cleanText(body.text ?? "", 300);
      o.dispute = createDisputeRecord(o, s.role, claim, body.vendorPct, now);
      o.status = "DISPUTED";
      delete o.releaseBy;
      delete o.releaseHeld;
      event(db, o, "DISPUTE_RAISED", s.role, { claimSha256: sha256(claim), proposedVendorPct: o.dispute.proposedVendorPct, ruleOutcome: o.dispute.ruleEvaluation.outcome, responseDeadline: o.dispute.responseDeadline ?? o.dispute.openedAt + DISPUTE_RESPONSE_WINDOW_MS }, now);
      queueMilestoneAnchor(db, o, "DISPUTE_RAISED", now);
      return ok(o);
    }
    case "dispute_respond": {
      if (o.status !== "DISPUTED" || !o.dispute) return fail(409, "This order is not in Negotiation Court.");
      if (o.dispute.stage !== "RAISED") return fail(409, "A response has already been recorded for this dispute.");
      const expectedResponder = o.dispute.raisedBy === "owner" ? "vendor" : "owner";
      if (s.role !== expectedResponder) return fail(403, `Only the ${expectedResponder} can respond to this dispute.`);
      if (body.vendorPct !== undefined && strictPct(body.vendorPct) === null) {
        return fail(400, "vendorPct must be a valid percentage between 0 and 100.");
      }
      const responseText = cleanText(body.text || body.reason || "", 300);
      if (!responseText) return fail(400, "Provide your response and evidence notes.");
      const counterPct = body.vendorPct !== undefined ? strictPct(body.vendorPct)! : 100;
      o.dispute.stage = "SELLER_RESPONDED";
      o.dispute.sellerResponse = responseText;
      if (expectedResponder === "vendor") {
        o.dispute.buyerProposedVendorPct ??= o.dispute.proposedVendorPct;
        o.dispute.sellerProposedVendorPct = counterPct;
      } else {
        o.dispute.sellerProposedVendorPct ??= o.dispute.proposedVendorPct;
        o.dispute.buyerProposedVendorPct = counterPct;
      }
      o.dispute.respondedAt = now;
      event(db, o, "DISPUTE_RESPONSE", s.role, { responseSha256: sha256(responseText), proposedVendorPct: counterPct }, now);
      return ok(o);
    }
    case "dispute_resolve": {
      if (o.status !== "DISPUTED" || !o.dispute) return fail(409, "This order is not waiting for Court settlement.");
      const deadline = o.dispute.responseDeadline ?? o.dispute.openedAt + DISPUTE_RESPONSE_WINDOW_MS;
      if (o.dispute.stage !== "SELLER_RESPONDED" && now < deadline) {
        if (body.resolvedBy === "arbitrator") {
          return fail(403, "Unauthorized arbitrator settlement is not permitted; only mutual agreement or deterministic rules may settle disputes.");
        }
        return fail(409, "Cannot settle before the counterparty responds or the Negotiation Court response deadline expires.");
      }

      const buyerPct = o.dispute.buyerProposedVendorPct ?? o.dispute.proposedVendorPct;
      const sellerPct = o.dispute.sellerProposedVendorPct;
      const isMutual = o.dispute.stage === "SELLER_RESPONDED" && sellerPct !== undefined && buyerPct === sellerPct;
      const derivedPct = isMutual ? buyerPct : o.dispute.ruleEvaluation.suggestedVendorPct;
      const derivedAuthority: "mutual" | "rule" = isMutual ? "mutual" : "rule";

      if (body.resolvedBy !== undefined && body.resolvedBy !== derivedAuthority) {
        return fail(403, `Unauthorized settlement authority '${body.resolvedBy}'; server enforces '${derivedAuthority}'.`);
      }

      if (body.vendorPct !== undefined) {
        const requestedPct = strictPct(body.vendorPct);
        if (requestedPct === null) return fail(400, "vendorPct must be a valid percentage between 0 and 100.");
        if (requestedPct !== derivedPct) {
          return fail(
            409,
            isMutual
              ? `Mutually agreed split is ${derivedPct}% vendor; buyer cannot alter it.`
              : `Proposals did not match; dispute must settle at the rule-evaluated split (${derivedPct}% vendor).`
          );
        }
      }

      const { pct, vendorBps, vendorPayout, ownerRefund } = splitAmounts(o.amount, derivedPct);
      const agent = db.agents.find((a) => a.id === o.agentId && a.owner === o.owner);
      if (agent && ownerRefund > 0) agent.spent = Math.max(0, (agent.spent ?? 0) - ownerRefund);
      const rationale =
        cleanText(body.rationale || body.reason || "", 240) ||
        `Settled via ${derivedAuthority} (${pct}% vendor / ${100 - pct}% owner refund).`;
      o.dispute.stage = "SETTLED";
      o.dispute.vendorBps = vendorBps;
      o.dispute.vendorPayout = vendorPayout;
      o.dispute.ownerRefund = ownerRefund;
      o.dispute.rationale = rationale;
      o.dispute.resolvedBy = derivedAuthority;
      o.dispute.resolvedAt = now;
      o.status = "SPLIT_SETTLED";
      o.closedAt = now;
      event(db, o, "DISPUTE_SETTLED", "owner", { resolvedBy: derivedAuthority, vendorBps, vendorPayout, ownerRefund, rationaleSha256: sha256(rationale) }, now);
      queueMilestoneAnchor(db, o, "DISPUTE_SETTLED", now);
      if (vendorPayout > 0) record(db, { at: now, type: "paid", category: o.category, amount: vendorPayout, vendor: o.vendor });
      return ok(o);
    }
    case "message": {
      if (!["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED", "DISPUTED", "RELEASED", "SPLIT_SETTLED"].includes(o.status)) {
        return fail(409, "Messages are available once an order has been funded.");
      }
      const msgText = cleanText(body.text ?? "", 600);
      if (!msgText) return fail(400, "Write a message before sending.");
      const list = (o.messages ??= []);
      if (list.length >= 50) return fail(409, "This order thread has reached the 50-message limit.");
      const msgId = `msg_${randomBytes(4).toString("hex")}`;
      list.push({ id: msgId, sender: s.role, text: msgText, at: now });
      event(db, o, "MESSAGE_SENT", s.role, { messageId: msgId, sender: s.role, length: msgText.length, sha256: sha256(msgText) }, now);
      return ok(o);
    }
  }
}

export function listOrders(db: Db, s: Session): Order[] {
  return db.orders
    .filter((o) => mine(o, s) && !(s.role === "vendor" && find(db, s, o.id) === null))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function orderDetail(db: Db, s: Session, id: string): Res<{ order: Order; events: EventRec[]; chainOk: boolean; head: { hash: string | null; count: number } }> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  const events = db.events.filter((e) => e.orderId === o.id);
  return ok({ order: o, events, chainOk: verifyChain(events, { headHash: o.headHash ?? null, count: o.eventCount ?? null }), head: { hash: o.headHash ?? null, count: o.eventCount ?? events.length } });
}

/* -------------------------------------------------------- vendor extras */

/** The GST invoice for a paid order. Only the owner or the vendor of that order can read it. */
export function invoiceFor(db: Db, s: Session, id: string): Res<Invoice> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  const vendor = db.accounts.find((a) => a.address === o.vendor && a.role === "vendor") ?? null;
  const owner = db.accounts.find((a) => a.address === o.owner && a.role === "owner") ?? null;
  const inv = buildInvoice(o, vendor, owner, o.vendorName, o.ownerOrg);
  return inv ? ok(inv) : fail(409, "An invoice is available once the order is paid.");
}

export function vendorStats(db: Db, vendor: string) {
  const orders = db.orders.filter((o) => o.vendor === vendor && o.fundedAt);
  const sum = (list: Order[]) => list.reduce((n, o) => n + o.amount, 0);
  const received = orders.length;
  const answered = orders.filter((o) => o.acceptedAt || o.status === "DECLINED");
  const accepted = orders.filter((o) => o.acceptedAt);
  const times = accepted.map((o) => (o.acceptedAt as number) - (o.fundedAt as number));
  const byCategory: Record<string, { paid: number; rejected: number }> = {};
  for (const o of orders) {
    const c = (byCategory[o.category] ??= { paid: 0, rejected: 0 });
    if (o.status === "RELEASED" || o.status === "SPLIT_SETTLED") c.paid += 1;
    if (o.revisions > 0 || o.status === "REFUNDED" || o.status === "SPLIT_SETTLED") c.rejected += 1;
  }
  const paidAmount = orders.reduce(
    (n, o) => n + (o.status === "RELEASED" ? o.amount : o.status === "SPLIT_SETTLED" ? (o.dispute?.vendorPayout ?? 0) : 0),
    0
  );
  return {
    locked: sum(orders.filter((o) => LOCKED.includes(o.status))),
    paid: Math.round(paidAmount * 100) / 100,
    received,
    answered: answered.length,
    acceptanceRate: answered.length ? Math.round((accepted.length / answered.length) * 100) : null,
    avgResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    completed: orders.filter((o) => o.status === "RELEASED" || o.status === "SPLIT_SETTLED").length,
    byCategory,
  };
}

/* ------------------------------------------------------------ signed limits */

const SIG = /^0x[0-9a-fA-F]{130}$/;

const parentHashOf = (db: Db, agent: OwnedAgent): string | null | "missing" => {
  if (!agent.parentId) return null;
  const parent = db.agents.find((a) => a.id === agent.parentId && a.owner === agent.owner);
  return parent?.capsule?.hash ?? "missing";
};

/** Step 1 of signing: the exact EIP-712 v2 typed data (plus optional AgentRegistry registration) for the owner's wallet. */
export function signingRequest(
  db: Db,
  s: Session,
  id: string,
  now: number
): Res<{
  agentId: string;
  nonce: string;
  typedData: WireTypedData;
  summary: string;
  registration?: { typedData: ReturnType<typeof registerAgentTypedData>; agentWallet: string; nonce: string; deadline: number };
}> {
  const agent = db.agents.find((a) => a.id === id && a.owner === s.address);
  if (!agent) return fail(404, "Agent not found.");
  if (agent.status !== "active") return fail(409, "This agent was revoked, so there is nothing to sign.");
  if (agent.capsule && !isLegacyCapsule(agent.capsule)) return fail(409, "This agent's limits are already signed.");
  const parentHash = parentHashOf(db, agent);
  if (parentHash === "missing") return fail(409, "Sign the parent agent first. A helper can only be signed after its parent.");

  const cfg = resolveContracts();
  const agentWallet = ensureAgentWallet(db, agent);
  // Reuse an unanswered request: two requests at once must not leave the first one unsignable.
  const nonce = agent.pendingNonce ?? newNonce();
  agent.pendingNonce = nonce;
  const vc = cfg.MissionRegistry ?? defaultVerifyingContract();
  const fields = { ...capsuleFields(agent, s.address), parentHash, agentWallet, version: "2" as const, verifyingContract: vc };

  let registration: { typedData: ReturnType<typeof registerAgentTypedData>; agentWallet: string; nonce: string; deadline: number } | undefined;
  if (!agent.agentRegistration) {
    const nowSec = Math.floor(now / 1000);
    const open = agent.pendingReg && agent.pendingReg.deadline > nowSec + 600 ? agent.pendingReg : null;
    const regNonce = open?.nonce ?? newNonce();
    const deadlineSec = open?.deadline ?? nowSec + 3600;
    const regVc = cfg.AgentRegistry ?? defaultVerifyingContract();
    const regTd = registerAgentTypedData({ owner: s.address, agentId: agent.id, agentWallet, nonce: regNonce, deadlineSec, verifyingContract: regVc });
    agent.pendingReg = { nonce: regNonce, deadline: deadlineSec, agentSig: "", verifyingContract: regVc };
    registration = { typedData: regTd, agentWallet, nonce: regNonce, deadline: deadlineSec };
  }

  return ok({
    agentId: agent.id,
    nonce,
    typedData: typedDataFor(fields, nonce),
    summary: plainSummary(fields, categoryLabel(agent.category), `${money(agent.budget)} ${CURRENCY}`),
    ...(registration ? { registration } : {}),
  });
}

/** Step 2: verify the owner's EIP-712 v2 MissionCapsule signature (and optional AgentRegistry registration) then save it. */
export async function submitSignature(
  db: Db,
  s: Session,
  id: string,
  signature: string,
  now: number,
  registrationSignature?: string
): Promise<Res<Agent>> {
  const agent = db.agents.find((a) => a.id === id && a.owner === s.address);
  if (!agent) return fail(404, "Agent not found.");
  if (agent.capsule && !isLegacyCapsule(agent.capsule)) return fail(409, "This agent's limits are already signed.");
  if (!agent.pendingNonce) return fail(409, "Ask for the signing request first.");
  if (!SIG.test(signature)) return fail(400, "That is not a valid signature.");
  const parentHash = parentHashOf(db, agent);
  if (parentHash === "missing") return fail(409, "Sign the parent agent first.");

  const cfg = resolveContracts();
  const agentWallet = ensureAgentWallet(db, agent);
  const vc = cfg.MissionRegistry ?? defaultVerifyingContract();
  const fields = { ...capsuleFields(agent, s.address), parentHash, agentWallet, version: "2" as const, verifyingContract: vc };
  const json = capsuleJson(fields, agent.pendingNonce);
  const stored: StoredCapsule = {
    json,
    hash: capsuleHash(json),
    signature,
    signer: s.address.toLowerCase(),
    nonce: agent.pendingNonce,
    signedAt: now,
    parentHash,
    version: "2",
    verifyingContract: vc,
    agentWallet,
  };
  const check = await verifyCapsule(fields, stored);
  if (!check.ok) return fail(400, check.reason ?? "The signature does not match.");

  if (registrationSignature && agent.pendingReg) {
    const regCheck = await verifyAndStoreRegistration(db, agent, s.address, registrationSignature, now);
    if (!regCheck.ok) return regCheck;
  }

  agent.capsule = stored;
  delete agent.pendingNonce;
  delete agent.pendingReg;
  return ok(strip(agent));
}

/**
 * Autonomous delegation: a signed parent agent hires a helper by itself.
 * The owner signed the parent once, and registered the parent's agent wallet with a wallet signature.
 * The helper's limits are signed by that parent wallet. They can only be smaller than the parent's:
 * the same checks as a manual helper apply (budget left, same category, depth, expiry).
 */
export async function delegateHelper(
  db: Db,
  ownerAddress: string,
  parentId: string,
  draft: { task: string; budget: number; name?: string; ttlHours?: number; perTxCap?: number },
  now: number
): Promise<Res<Agent>> {
  const parent = db.agents.find((a) => a.id === parentId && a.owner === ownerAddress);
  if (!parent) return fail(404, "Agent not found.");
  if (!parent.capsule || isLegacyCapsule(parent.capsule)) return fail(409, "The owner has not signed this agent's limits yet, so it cannot hire helpers.");
  if (!parent.agentRegistration) return fail(409, "This agent's wallet was not registered by the owner, so it cannot sign for helpers.");
  const keyEntry = db.agentKeys?.[parent.id];
  if (!keyEntry) return fail(409, "This agent has no signing wallet.");
  const parentWallet = ensureAgentWallet(db, parent);

  const added = addAgent(
    db,
    ownerAddress,
    {
      name: draft.name,
      task: draft.task,
      category: parent.category,
      budget: draft.budget,
      parentId: parent.id,
      ttlHours: draft.ttlHours ?? 24,
      ...(draft.perTxCap !== undefined ? { policy: { perTxCap: draft.perTxCap } } : {}),
    },
    "delegated",
    now
  );
  if (!added.ok) return added;
  const helper = db.agents.find((a) => a.id === added.data.id)!;
  const cfg = resolveContracts();
  const vc = cfg.MissionRegistry ?? defaultVerifyingContract();
  const helperWallet = ensureAgentWallet(db, helper);
  const nonce = newNonce();
  const fields = { ...capsuleFields(helper, ownerAddress), parentHash: parent.capsule.hash, agentWallet: helperWallet, version: "2" as const, verifyingContract: vc };
  const signature = await privateKeyToAccount(decryptAgentKey(keyEntry)).signTypedData(toViem(typedDataFor(fields, nonce)) as Parameters<ReturnType<typeof privateKeyToAccount>["signTypedData"]>[0]);
  const json = capsuleJson(fields, nonce);
  const stored: StoredCapsule = {
    json,
    hash: capsuleHash(json),
    signature,
    signer: parentWallet.toLowerCase(),
    nonce,
    signedAt: now,
    parentHash: parent.capsule.hash,
    version: "2",
    verifyingContract: vc,
    agentWallet: helperWallet,
    delegatedBy: parentWallet.toLowerCase(),
  };
  const check = await verifyCapsule(fields, stored, { parentWallet });
  if (!check.ok) {
    db.agents = db.agents.filter((a) => a.id !== helper.id);
    return fail(500, check.reason ?? "Could not sign the helper's limits.");
  }
  helper.capsule = stored;
  return ok(strip(helper));
}

async function verifyAndStoreRegistration(db: Db, agent: OwnedAgent, owner: string, ownerSig: string, now: number): Promise<Res<AgentRegistration>> {
  if (!SIG.test(ownerSig)) return fail(400, "That is not a valid agent registration signature.");
  const pending = agent.pendingReg;
  const keyEntry = db.agentKeys?.[agent.id];
  if (!pending || !agent.agentWallet || !keyEntry) return fail(409, "Agent wallet registration request is missing.");
  const pk = decryptAgentKey(keyEntry);
  const regTd = registerAgentTypedData({
    owner,
    agentId: agent.id,
    agentWallet: agent.agentWallet,
    nonce: pending.nonce,
    deadlineSec: pending.deadline,
    verifyingContract: pending.verifyingContract,
  });
  const recoveredOwner = await recoverSigner(regTd, ownerSig);
  if (recoveredOwner !== owner.toLowerCase()) return fail(400, "Agent registration signature was not made by the owner.");
  const agentAccount = privateKeyToAccount(pk);
  const agentSig = await agentAccount.signTypedData(toViem(regTd) as Parameters<typeof agentAccount.signTypedData>[0]);
  const reg: AgentRegistration = {
    agentWallet: agent.agentWallet,
    nonce: pending.nonce,
    deadline: pending.deadline,
    ownerSig,
    agentSig,
    registeredAt: now,
    verifyingContract: pending.verifyingContract,
  };
  agent.agentRegistration = reg;
  return ok(reg);
}

/** Standalone agent identity registration request & submission (for existing agents or explicit registration UI). */
export function agentRegistrationRequest(db: Db, s: Session, id: string, now: number) {
  const agent = db.agents.find((a) => a.id === id && a.owner === s.address);
  if (!agent) return fail(404, "Agent not found.");
  if (agent.status !== "active") return fail(409, "Revoked agents cannot be registered.");
  const cfg = resolveContracts();
  const agentWallet = ensureAgentWallet(db, agent);
  const nonce = newNonce();
  const deadline = Math.floor(now / 1000) + 3600;
  const vc = cfg.AgentRegistry ?? defaultVerifyingContract();
  agent.pendingReg = { nonce, deadline, agentSig: "", verifyingContract: vc };
  return ok({
    agentId: agent.id,
    agentWallet,
    nonce,
    deadline,
    typedData: registerAgentTypedData({ owner: s.address, agentId: agent.id, agentWallet, nonce, deadlineSec: deadline, verifyingContract: vc }),
  });
}

export async function submitAgentRegistration(db: Db, s: Session, id: string, ownerSig: string, now: number): Promise<Res<Agent>> {
  const agent = db.agents.find((a) => a.id === id && a.owner === s.address);
  if (!agent) return fail(404, "Agent not found.");
  if (!agent.pendingReg) return fail(409, "Ask for a registration challenge first.");
  const r = await verifyAndStoreRegistration(db, agent, s.address, ownerSig, now);
  if (!r.ok) return r;
  delete agent.pendingReg;
  return ok(strip(agent));
}

export const roleOk = (s: Session, role: Role) => s.role === role;
export { strip as stripOwner, isLive };

/* ---------------------------------------------------------------- profile */

export function updateAccount(db: Db, s: Session, input: { org?: string; contact?: string; gst?: string; category?: string }): Res<Account> {
  const acc = getAccount(db, s);
  if (!acc) return fail(404, "Account not found.");
  const org = cleanText(input.org ?? "", 60);
  const contact = cleanText(input.contact ?? "", 60);
  if (!org || !contact) return fail(400, "Please fill in your business name and your name.");
  const gst = cleanText(input.gst ?? "", 15).toUpperCase();
  acc.org = org;
  acc.contact = contact;
  if (gst) acc.gst = gst;
  else delete acc.gst;
  if (s.role === "vendor") {
    if (isCategory(input.category)) acc.category = input.category;
    // Listings show the vendor's current name.
    for (const svc of db.services) if (svc.vendor === acc.address) svc.vendorName = org;
  }
  return ok(acc);
}

/** Removes one side of a wallet's account. Finished orders stay as the other party's record. */
export function deleteAccount(db: Db, s: Session): Res<{ deleted: true }> {
  const acc = getAccount(db, s);
  if (!acc) return fail(404, "Account not found.");
  const open = db.orders.some((o) => (s.role === "owner" ? o.owner === s.address : o.vendor === s.address) && LOCKED.includes(o.status));
  if (open) return fail(409, "You still have orders with money in escrow. Finish or cancel them first.");
  if (s.role === "owner") db.agents = db.agents.filter((a) => a.owner !== s.address);
  else db.services = db.services.filter((x) => x.vendor !== s.address);
  db.accounts = db.accounts.filter((a) => !(a.address === s.address && a.role === s.role));
  return ok({ deleted: true });
}

export function exportData(db: Db, s: Session, now: number) {
  const orders = listOrders(db, s);
  const ids = new Set(orders.map((o) => o.id));
  return {
    exportedAt: new Date(now).toISOString(),
    note: "DemoINR only. Nothing here is real money.",
    role: s.role,
    wallet: s.address,
    account: getAccount(db, s),
    agents: s.role === "owner" ? ownerAgents(db, s.address) : [],
    services: s.role === "vendor" ? db.services.filter((x) => x.vendor === s.address) : [],
    orders,
    events: db.events.filter((e) => ids.has(e.orderId)),
  };
}

/* --------------------------------------------------------------- activity */

export type ActivityItem = { orderId: string; orderTitle: string; counterparty: string; amount: number; status: OrderStatus; event: EventRec };

/** Every event across all of this user's orders, newest first. */
export function activityFeed(db: Db, s: Session, limit = 80): ActivityItem[] {
  const orders = listOrders(db, s);
  const byId = new Map(orders.map((o) => [o.id, o]));
  return db.events
    .filter((e) => byId.has(e.orderId))
    .map((e) => {
      const o = byId.get(e.orderId) as Order;
      return { orderId: o.id, orderTitle: o.serviceTitle, counterparty: s.role === "owner" ? o.vendorName : o.ownerOrg, amount: o.amount, status: o.status, event: e };
    })
    .sort((a, b) => b.event.at - a.event.at || b.event.seq - a.event.seq)
    .slice(0, limit);
}


/* ---------------------------------------------------------- verification link */

/** The owner or the vendor can share a public, read-only proof that this order's record was not changed. */
export function shareOrder(db: Db, s: Session, id: string, action: "create" | "revoke", now: number): Res<{ token: string | null }> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  if (action === "revoke") {
    delete o.shareToken;
    delete o.sharedAt;
    return ok({ token: null });
  }
  if (!o.shareToken) {
    o.shareToken = randomBytes(16).toString("hex");
    o.sharedAt = now;
  }
  return ok({ token: o.shareToken });
}

/* ----------------------------------------------------------------- anchoring */

/** Step 1: check the record is sound and decide what would be written. Nothing is sent here. */
export function anchorPlan(db: Db, s: Session, id: string): Res<{ orderId: string; headHash: string; count: number; alreadyDone: Anchor | null }> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  const events = db.events.filter((e) => e.orderId === o.id);
  if (!o.headHash || !o.eventCount || events.length === 0) return fail(409, "There is no record to anchor yet.");
  if (!verifyChain(events, { headHash: o.headHash, count: o.eventCount })) return fail(409, "This order's record does not verify, so it will not be anchored.");
  const last = o.anchors?.at(-1);
  return ok({ orderId: o.id, headHash: o.headHash, count: o.eventCount, alreadyDone: last && last.headHash === o.headHash ? last : null });
}

/** Step 2 (after the transaction was sent): remember where it went. */
export function anchorRecord(
  db: Db,
  s: Session,
  id: string,
  a: { tx: string; block?: number; headHash: string; count: number; milestone?: string; method?: "calldata" | "anchor-log"; network?: "base-sepolia" | "local-evm" },
  now: number
): Res<Order> {
  const o = find(db, s, id);
  if (!o) return fail(404, "Order not found.");
  (o.anchors ??= []).push({
    tx: a.tx,
    ...(a.block ? { block: a.block } : {}),
    headHash: a.headHash,
    count: a.count,
    at: now,
    chainId: ANCHOR_CHAIN_ID,
    ...(a.milestone ? { milestone: a.milestone } : {}),
    ...(a.method ? { method: a.method } : {}),
    ...(a.network ? { network: a.network } : {}),
  });
  if (o.anchors.length > 20) o.anchors = o.anchors.slice(-20);
  o.anchorStatus = { state: "VERIFIED", attempts: (o.anchorStatus?.attempts ?? 0) + 1, lastMilestone: a.milestone ?? "MANUAL" };
  return ok(o);
}

/** What a stranger holding the link may see: the chain itself, nothing about who is involved. */
export function publicReceipt(db: Db, token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const o = db.orders.find((x) => x.shareToken === token);
  if (!o) return null;
  const events = db.events
    .filter((e) => e.orderId === o.id)
    .map(({ seq, orderId, type, actor, at, payload, prevHash, hash }) => ({ seq, orderId, type, actor, at, payload, prevHash, hash }));
  const agent = db.agents.find((a) => a.id === o.agentId && a.owner === o.owner);
  const cap = agent?.capsule;
  // Only the hash of the private task text is shared, never the text itself.
  const capsule = agent && cap
    ? {
        signer: cap.signer,
        signature: cap.signature,
        typedData: typedDataWithHash(
          {
            owner: o.owner,
            id: agent.id,
            name: agent.name,
            category: agent.category,
            budget: agent.budget,
            expiresAt: agent.expiresAt,
            parentHash: cap.parentHash,
            ...(agent.policy ? { policy: agent.policy } : {}),
            ...(cap.agentWallet ?? agent.agentWallet ? { agentWallet: cap.agentWallet ?? agent.agentWallet } : {}),
            version: isLegacyCapsule(cap) ? "1" : "2",
            ...(isLegacyCapsule(cap) ? {} : { verifyingContract: cap.verifyingContract ?? defaultVerifyingContract() }),
          },
          cap.nonce,
          cap.hash
        ),
      }
    : null;
  const g = guardianKeyStatus();
  return {
    orderId: o.id,
    status: o.status,
    category: o.category,
    amount: o.amount,
    capsule,
    guardian: {
      publicAddress: g.address,
      configured: g.ok,
      error: g.reason,
      attestationSigner: o.attestation?.signer ?? null,
    },
    anchors: o.anchors ?? [],
    headHash: o.headHash ?? null,
    eventCount: o.eventCount ?? events.length,
    deliverableSha256: o.deliverable?.sha256 ?? null,
    events,
  };
}


/* --------------------------------------------------------- search + insights */

/** What a buyer would want to know about a seller at a glance, from real orders only. */
export function vendorBadges(db: Db): Map<string, Badge> {
  const out = new Map<string, Badge>();
  const vendors = new Set(db.services.map((x) => x.vendor));
  for (const v of vendors) {
    const st = vendorStats(db, v);
    out.set(v, { paid: st.completed, acceptancePct: st.acceptanceRate, replyMs: st.avgResponseMs, isNew: st.received === 0 });
  }
  return out;
}

export type SearchInput = { q?: string; category?: string; min?: unknown; max?: unknown; maxHours?: unknown; sort?: string };

const num = (v: unknown) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) || Number(v) < 0 ? undefined : Math.min(Number(v), MAX_BUDGET));

export function parseSearch(input: SearchInput): Params {
  const q = String(input.q ?? "").slice(0, 80).trim();
  const sort = SORTS.find((x) => x === input.sort) ?? "relevance";
  return { q, category: isCategory(input.category) ? input.category : undefined, min: num(input.min), max: num(input.max), maxHours: num(input.maxHours) === undefined ? undefined : Math.min(num(input.maxHours)!, 1_000_000), sort: sort as Sort };
}

/** Sellers who still have to verify are not shown to buyers or bargained with. */
export function listable(db: Db, services: Service[]): Service[] {
  const hidden = new Set(db.accounts.filter((a) => a.role === "vendor" && a.needsVerify && !a.verification).map((a) => a.address));
  return hidden.size ? services.filter((x) => !hidden.has(x.vendor)) : services;
}

export function searchMarket(db: Db, s: Session, input: SearchInput, now: number) {
  const p = parseSearch(input);
  // Owners never see their own listings; sellers see everyone's, with their own marked.
  const pool = s.role === "owner" ? listable(db, db.services.filter((x) => x.vendor !== s.address)) : db.services;
  const checked = new Set(db.accounts.filter((a) => a.role === "vendor" && (a.verification || a.demo)).map((a) => a.address));
  const results = searchServices(pool, vendorBadges(db), p).slice(0, 60).map((r) => ({ ...r, service: publicService(r.service, s.address), mine: r.service.vendor === s.address, verified: checked.has(r.service.vendor) }));
  const norm = normaliseQuery(p.q);
  if (norm.length >= 2) record(db, { at: now, type: "search", category: p.category && isCategory(p.category) ? p.category : results[0]?.service.category, query: norm });
  const related = results.length === 0 ? CATEGORIES.filter((c) => c.id !== "GENERAL" && db.services.some((x) => x.category === c.id && x.active)).slice(0, 4).map((c) => c.id) : [];
  return { results, total: results.length, related, params: p, wrote: norm.length >= 2 };
}

export function marketInsights(db: Db, s: Session, categoryParam: string | undefined, now: number) {
  const agents: Agent[] = db.agents.map((a) => strip(a));
  const stats = allCategories(db.signals, db.services, agents, now);
  const mineServices = db.services.filter((x) => x.vendor === s.address);
  const account = getAccount(db, s);
  const main: Category | null = isCategory(categoryParam) ? categoryParam : (mineServices[0]?.category ?? account?.category ?? "DATA_PROCESSING");
  const focus = categoryStats(db.signals, db.services, agents, main as Category, now);
  const mine = mineServices.map((m) => position(m, categoryStats(db.signals, db.services, agents, m.category, now), db.services));
  const trending = [...stats].filter((x) => x.thisWeek + x.lastWeek > 0).sort((a, b) => (b.deltaPct ?? -999) - (a.deltaPct ?? -999) || b.thisWeek - a.thisWeek);
  // You versus the market, from real finished jobs only.
  const badges = [...vendorBadges(db).values()].filter((b) => !b.isNew);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const yours = vendorBadges(db).get(s.address) ?? null;
  return {
    updatedAt: now,
    focus: main,
    digest: digest(stats, mine, main),
    trending,
    focusStats: focus,
    opportunities: opportunities(stats),
    searches: topSearches(db.signals, now, undefined, 6),
    focusSearches: topSearches(db.signals, now, main as Category, 5),
    mine,
    youVsMarket: {
      yours: yours && !yours.isNew ? yours : null,
      marketReplyMs: avg(badges.map((b) => b.replyMs).filter((n): n is number => n !== null)),
      marketAcceptancePct: avg(badges.map((b) => b.acceptancePct).filter((n): n is number => n !== null)),
    },
  };
}

/* ----------------------------------------------------------- negotiation */

// Demo mode allows many rehearsals in one day.
const MAX_NEGOTIATIONS_PER_DAY = process.env.DEMO_MODE === "1" ? 500 : 20;
const MAX_OPEN_NEGOTIATIONS = process.env.DEMO_MODE === "1" ? 100 : 5;
const DAY = 24 * HOUR;
const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null;
};

/** Hides what only the owner of a listing may see. Buyers never learn the vendor's floor. */
export function publicService<T extends Service>(svc: T, viewer?: string): T {
  if (viewer && svc.vendor === viewer) return svc;
  const { floorPrice, autoNegotiate, agent, ...rest } = svc;
  void autoNegotiate;
  void agent;
  return { ...rest, negotiable: floorPrice !== undefined } as unknown as T;
}


type EngineParams = { id: string; task: string; category: Category; ceiling: number; maxRounds?: number; minTrust?: number; createdAt?: number; prefer?: string; quantity?: number; only?: (s: Service) => boolean; judgments?: Map<string, Judgment>; seatLive?: boolean };

/** Runs the negotiation engine for one agent and adds the owner-facing warnings. Shared by start and answer. */
function runEngine(db: Db, owner: string, agent: OwnedAgent | Agent, p: EngineParams, answers: Record<string, string>, now: number): Negotiation {
  const left = remaining(ownerAgents(db, owner), agent);
  const neg = negotiate({
    id: p.id,
    owner,
    agentId: agent.id,
    agentName: agent.name,
    task: p.task,
    category: p.category,
    ceiling: p.ceiling,
    maxRounds: p.maxRounds,
    now,
    createdAt: p.createdAt,
    services: p.only ? listable(db, db.services).filter(p.only) : listable(db, db.services),
    quantity: p.quantity,
    judgments: p.judgments,
    seatLive: p.seatLive,
    badges: vendorBadges(db),
    minTrust: p.minTrust,
    prefer: p.prefer,
    answers,
    // The Guardian pre-check, at the lowest price the vendor could ever accept.
    allowed: (svc, price) => guardianCheck({ agent, owner, left, service: svc, amount: price, now, floor: svc.floorPrice }).decision !== "BLOCK",
  });
  // Price sanity: far above what this category normally pays is flagged for the owner.
  const paid = db.signals.filter((x) => x.category === neg.category && x.amount !== undefined && (x.type === "paid" || x.type === "demand")).map((x) => x.amount as number);
  const mid = paid.length >= 5 ? median(paid) : null;
  if (neg.chosen && mid && neg.chosen.price > mid * 2) neg.warnings = [`This price (${money(neg.chosen.price)} ${CURRENCY}) is more than double the usual for this category (about ${money(mid)} ${CURRENCY}). Check it before you order.`];
  if (neg.chosen) {
    const svc = db.services.find((x) => x.id === neg.chosen!.serviceId);
    if (svc) {
      const drift = guardianCheck({ agent, owner, left, service: svc, amount: neg.chosen.price, now, floor: neg.chosen.price }).advisories;
      if (drift?.length) neg.warnings = [...(neg.warnings ?? []), ...drift];
    }
  }
  return neg;
}

/** The owner answers the agent's questions; bargaining then runs with the same ceiling. */
export function answerNegotiation(db: Db, s: Session, id: string, raw: unknown, now: number): Res<Negotiation> {
  const idx = db.negotiations.findIndex((x) => x.id === id && x.owner === s.address);
  const old = db.negotiations[idx];
  if (!old) return fail(404, "Negotiation not found.");
  if (old.status !== "QUESTIONS" || !old.questions) return fail(409, "That negotiation is not waiting for answers.");
  if (now > old.expiresAt) return fail(409, "That negotiation has expired. Start again.");
  const agent = ownerAgents(db, s.address).find((a) => a.id === old.agentId);
  if (!agent || agent.status !== "active") return fail(409, "That agent has been switched off.");
  const given = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const answers: Record<string, string> = { ...(old.answers ?? {}) };
  for (const q of old.questions) {
    const a = cleanText(String(given[q.key] ?? ""), 200);
    if (a) answers[q.key] = a;
  }
  const missing = old.questions.find((q) => !answers[q.key]);
  if (missing) return fail(400, `Please answer: ${missing.text}`);
  const neg = runEngine(db, s.address, agent, { id: old.id, task: old.task, category: old.category, ceiling: old.ceiling, maxRounds: old.maxRounds, createdAt: old.createdAt }, answers, now);
  neg.answers = answers;
  db.negotiations[idx] = neg;
  return ok(neg);
}

/** Stores friendlier wording for the rounds of one negotiation. The numbers and the hash-covered notes never change. */
export function saveNarration(db: Db, s: Session, id: string, lines: string[][], now?: number): Res<Negotiation> {
  const n = db.negotiations.find((x) => x.id === id && x.owner === s.address);
  if (!n) return fail(404, "Negotiation not found.");
  n.threads.forEach((t, ti) => t.rounds.forEach((r, ri) => {
    const line = cleanText(lines[ti]?.[ri] ?? "", 160);
    if (line) r.say = line;
  }));
  // Both screens start a few seconds from now, so the buyer and the seller see each message together.
  if (now !== undefined) n.liveAt = now + 5000;
  return ok(n);
}

export function getNegotiation(db: Db, s: Session, id: string): Res<Negotiation> {
  const n = db.negotiations.find((x) => x.id === id && x.owner === s.address);
  return n ? ok(n) : fail(404, "Negotiation not found.");
}

/** A plain list of every purchase, with what was saved and what deserves a second look. */
export function spendReview(db: Db, s: Session, now: number) {
  const badges = vendorBadges(db);
  const rows = db.orders
    .filter((o) => o.owner === s.address && o.status !== "BLOCKED" && o.status !== "PROPOSED")
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((o) => {
      const neg = o.negotiation ? db.negotiations.find((n) => n.id === o.negotiation!.id) : undefined;
      const ask = neg?.threads.find((t) => t.serviceId === o.serviceId)?.ask ?? db.services.find((x) => x.id === o.serviceId)?.price ?? o.amount;
      const badge = badges.get(o.vendor);
      const flags: string[] = [];
      if (!badge || badge.paid === 0) flags.push("Vendor has no finished jobs yet");
      if (neg?.warnings?.length) flags.push(...neg.warnings);
      for (const a of o.verdict.advisories ?? []) flags.push(a);
      if (o.status === "REJECTED" || o.status === "REFUNDED" || o.status === "EXPIRED") flags.push("The delivery did not go through");
      if (o.status === "DISPUTED") flags.push("Currently escalated in Negotiation Court");
      if (o.status === "SPLIT_SETTLED") flags.push(`Split settled in Negotiation Court (${o.dispute?.vendorPayout ?? 0} vendor / ${o.dispute?.ownerRefund ?? 0} refund)`);
      return {
        orderId: o.id,
        at: o.createdAt,
        vendorName: o.vendorName,
        title: o.serviceTitle,
        purpose: o.task,
        agentName: o.agentName,
        amount: o.amount,
        asked: ask,
        saved: o.negotiation ? Math.max(0, Math.round((ask - o.amount) * 100) / 100) : 0,
        negotiated: !!o.negotiation,
        status: o.status,
        trust: badge ? { paid: badge.paid, acceptancePct: badge.acceptancePct } : null,
        flags,
      };
    });
  const spent = rows.filter((r) => !["CANCELLED", "DECLINED", "EXPIRED", "REFUNDED"].includes(r.status)).reduce((n, r) => n + r.amount, 0);
  return { rows, totals: { spent: Math.round(spent * 100) / 100, saved: Math.round(rows.reduce((n, r) => n + r.saved, 0) * 100) / 100, flagged: rows.filter((r) => r.flags.length).length, count: rows.length }, asOf: now };
}

export function startNegotiation(db: Db, s: Session, input: { agentId?: string; task?: string; ceiling?: number; maxRounds?: number; minTrust?: number; prefer?: string; quantity?: number; only?: (s: Service) => boolean; judgments?: Map<string, Judgment>; seatLive?: boolean }, now: number): Res<Negotiation> {
  const owner = getAccount(db, s);
  if (!owner || s.role !== "owner") return fail(403, "Create your owner account first.");
  const agent = ownerAgents(db, s.address).find((a) => a.id === input.agentId);
  if (!agent) return fail(404, "Pick one of your agents.");
  if (agent.status !== "active") return fail(409, "That agent has been switched off.");
  const mine = db.negotiations.filter((n) => n.owner === s.address);
  if (mine.filter((n) => now - n.createdAt < DAY).length >= MAX_NEGOTIATIONS_PER_DAY) return fail(429, "That is the most negotiations allowed in a day. Try again later.");
  if (mine.filter((n) => (n.status === "AGREED" || n.status === "ESCALATED" || n.status === "QUESTIONS") && now <= n.expiresAt).length >= MAX_OPEN_NEGOTIATIONS) return fail(409, "Finish or cancel your open negotiations first.");

  // The ceiling is the owner's real limit and can only be lowered by the request, never raised.
  const left = remaining(ownerAgents(db, s.address), agent);
  const hard = Math.min(left, agent.policy?.perTxCap ?? left);
  const asked = Number(input.ceiling);
  const ceiling = Number.isFinite(asked) && asked > 0 ? Math.min(asked, hard) : hard;
  if (!(ceiling > 0)) return fail(409, "This agent has no budget left to spend.");
  const task = cleanText(input.task ?? "", 200) || cleanText(agent.task, 200);

  const neg = runEngine(db, s.address, agent, { id: `ng_${randomUUID().slice(0, 10)}`, task, category: agent.category, ceiling, maxRounds: input.maxRounds, minTrust: Number.isFinite(Number(input.minTrust)) ? Number(input.minTrust) : undefined, prefer: input.prefer, quantity: input.quantity, only: input.only, judgments: input.judgments, seatLive: input.seatLive }, {}, now);
  db.negotiations.push(neg);
  return ok(neg);
}

/** Owners see their own negotiations. Vendors see only threads with them, and never the buyer's ceiling. */
export function listNegotiations(db: Db, s: Session): unknown[] {
  if (s.role === "owner") return db.negotiations.filter((n) => n.owner === s.address).sort((a, b) => b.createdAt - a.createdAt);
  return db.negotiations
    .filter((n) => n.threads.some((t) => t.vendor === s.address))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((n) => ({ id: n.id, status: n.status, createdAt: n.createdAt, expiresAt: n.expiresAt, task: n.task, liveAt: n.liveAt, thread: n.threads.find((t) => t.vendor === s.address) }));
}

export function cancelNegotiation(db: Db, s: Session, id: string): Res<Negotiation> {
  const n = db.negotiations.find((x) => x.id === id && x.owner === s.address);
  if (!n) return fail(404, "Negotiation not found.");
  if (n.status !== "AGREED" && n.status !== "ESCALATED" && n.status !== "QUESTIONS") return fail(409, "This negotiation is already over.");
  n.status = "CANCELLED";
  return ok(n);
}

/** A vendor approves or declines an offer their agent held back for them. */
export function vendorDecide(db: Db, s: Session, id: string, decision: "approve" | "decline", now: number): Res<{ status: string }> {
  if (s.role !== "vendor") return fail(403, "Only vendors can do that.");
  const n = db.negotiations.find((x) => x.id === id);
  const t = n?.threads.find((x) => x.vendor === s.address && x.state === "ESCALATED");
  if (!n || !t || n.status === "CANCELLED" || n.status === "EXPIRED") return fail(404, "Nothing is waiting for you there.");
  if (now > n.expiresAt) return fail(409, "That offer has expired.");
  const svc = db.services.find((x) => x.id === t.serviceId);
  if (decision === "decline" || !svc || t.price === undefined || t.price < floorOf(svc)) {
    t.state = "DECLINED";
    t.reason = "The vendor declined.";
  } else {
    t.state = "AGREED";
    t.reason = "Approved by the vendor.";
    const last = t.rounds[t.rounds.length - 1];
    t.rounds.push({ from: "vendor", price: t.price, note: "Approved by the vendor.", at: now, hash: sha256(canonical({ prev: last?.hash ?? "", price: t.price, now })) });
    if (!n.chosen || t.price < n.chosen.price) {
      n.status = "AGREED";
      n.chosen = { serviceId: t.serviceId, vendor: t.vendor, price: t.price, floor: t.price, transcriptHash: t.rounds[t.rounds.length - 1].hash };
      n.why = `${t.vendorName} approved ${money(t.price)} ${CURRENCY}.`;
    }
  }
  if (n.status === "ESCALATED" && !n.threads.some((x) => x.state === "ESCALATED")) n.status = "FAILED";
  return ok({ status: n.status });
}
