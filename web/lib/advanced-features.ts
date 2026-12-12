import { randomUUID } from "node:crypto";
import { allocated, cleanText, descendantIds, money, remaining, revokeCascade, type Agent } from "@/lib/agents";
import { guardianCheck, sha256, type Order, type Verdict } from "@/lib/market";
import type { Db, DatasetShare, OwnedAgent } from "@/lib/market-store";

/* ---------------------------------------------------------------- Kill Switch */

export function getKillSwitchState(db: Db, owner: string) {
  const mine = db.agents.filter((a) => a.owner === owner);
  const ks = db.killSwitch?.[owner];
  return {
    paused: !!ks?.paused,
    at: ks?.at ?? null,
    reason: ks?.reason ?? null,
    onChainTx: ks?.onChainTx ?? null,
    activeAgentsCount: mine.filter((a) => a.status === "active").length,
    revokedAgentsCount: mine.filter((a) => a.status === "revoked").length,
  };
}

export function activateOwnerKillSwitch(
  db: Db,
  owner: string,
  reason: string | undefined,
  now: number,
  onChainTx?: string
) {
  db.killSwitch ??= {};
  const prev = db.killSwitch[owner];
  const prevTxs = prev?.usedTxs ?? [];
  const usedTxs = onChainTx ? Array.from(new Set([...prevTxs, onChainTx.toLowerCase()])) : prevTxs;
  const cleanReason = cleanText(reason ?? "", 160) || "Emergency kill switch activated by owner.";
  db.killSwitch[owner] = {
    paused: true,
    at: now,
    reason: cleanReason,
    ...(onChainTx ? { onChainTx } : {}),
    ...(usedTxs.length ? { usedTxs } : {}),
  };
  const mine = db.agents.filter((a) => a.owner === owner);
  let revokedCount = 0;
  for (const a of mine) {
    if (a.status === "active") {
      const cascaded = revokeCascade(mine, a.id, now);
      for (const c of cascaded) {
        const stored = db.agents.find((x) => x.id === c.id && x.owner === owner);
        if (stored && stored.status !== c.status) {
          stored.status = c.status;
          stored.revokedAt = c.revokedAt ?? now;
          revokedCount += 1;
        }
      }
    }
  }
  for (const n of db.negotiations) {
    if (n.owner === owner && (n.status === "AGREED" || n.status === "ESCALATED" || n.status === "QUESTIONS")) {
      n.status = "CANCELLED";
    }
  }
  return { ...getKillSwitchState(db, owner), revokedCount };
}

export function resumeOwnerKillSwitch(db: Db, owner: string, now: number) {
  db.killSwitch ??= {};
  const prev = db.killSwitch[owner];
  db.killSwitch[owner] = {
    paused: false,
    at: now,
    reason: prev?.reason ? `Resumed after: ${prev.reason}` : "Resumed by owner.",
    ...(prev?.usedTxs?.length ? { usedTxs: prev.usedTxs } : {}),
  };
  return getKillSwitchState(db, owner);
}

/* ---------------------------------------------------------------- Time Machine */

export type TimeMachineResult = {
  simulationOnly: true;
  atTime: number;
  evaluatedAt: number;
  agentFoundAtTime: boolean;
  historicalState: {
    status: "not_created" | "unsigned" | "active" | "revoked" | "expired" | "kill_switched";
    spentAtTime: number;
    allocatedAtTime: number;
    leftAtTime: number;
  };
  currentState: {
    status: "active" | "revoked" | "expired" | "kill_switched";
    spentNow: number;
    allocatedNow: number;
    leftNow: number;
  };
  historicalVerdict: Verdict;
  currentVerdict: Verdict;
  differences: string[];
};

function agentSpentAtTime(db: Db, owner: string, agentId: string, atTime: number): number {
  const orderIds = new Set(db.orders.filter((o) => o.owner === owner && o.agentId === agentId && o.createdAt <= atTime).map((o) => o.id));
  let spent = 0;
  for (const e of db.events) {
    if (!orderIds.has(e.orderId) || e.at > atTime) continue;
    if (e.type === "ESCROW_FUNDED") spent += Number(e.payload.amount ?? 0);
    else if (e.type === "REFUNDED" || e.type === "EXPIRED_REFUNDED" || e.type === "CANCELLED") {
      spent = Math.max(0, spent - Number(e.payload.amount ?? 0));
    } else if (e.type === "DISPUTE_SETTLED") {
      spent = Math.max(0, spent - Number(e.payload.ownerRefund ?? 0));
    }
  }
  return Math.round(spent * 100) / 100;
}

export function replayTimeMachine(
  db: Db,
  owner: string,
  input: { atTime: number; agentId: string; serviceId: string; amount: number; task?: string },
  now: number
): { ok: true; data: TimeMachineResult } | { ok: false; status: number; error: string } {
  const mine = db.agents.filter((a) => a.owner === owner);
  const agent = mine.find((a) => a.id === input.agentId);
  if (!agent) return { ok: false, status: 404, error: "Agent not found." };
  const svc = db.services.find((s) => s.id === input.serviceId);
  if (!svc) return { ok: false, status: 404, error: "Service not found." };
  const atTime = Number(input.atTime);
  if (!Number.isFinite(atTime) || atTime <= 0) return { ok: false, status: 400, error: "Choose a valid historical timestamp." };

  // Reconstruct historical agent snapshot at `atTime`.
  const existed = agent.createdAt <= atTime;
  const signedAtTime = !!agent.capsule && agent.capsule.signedAt <= atTime;
  const revokedAtTime = agent.status === "revoked" && (agent.revokedAt ?? Infinity) <= atTime;
  const ks = db.killSwitch?.[owner];
  const pausedAtTime = !!ks?.paused && ks.at <= atTime;

  const historicalAgents: OwnedAgent[] = mine
    .filter((a) => a.createdAt <= atTime)
    .map((a) => {
      const aRevoked = a.status === "revoked" && (a.revokedAt ?? Infinity) <= atTime;
      const aSigned = a.capsule && a.capsule.signedAt <= atTime ? a.capsule : undefined;
      return {
        ...a,
        status: aRevoked ? ("revoked" as const) : ("active" as const),
        spent: agentSpentAtTime(db, owner, a.id, atTime),
        capsule: aSigned,
      };
    });

  const histAgent: Agent = existed
    ? historicalAgents.find((a) => a.id === agent.id)!
    : { ...agent, status: "revoked", spent: 0, capsule: undefined };
  const spentAtTime = existed ? histAgent.spent : 0;
  const allocatedAtTime = existed ? allocated(historicalAgents, histAgent.id) : 0;
  const leftAtTime = existed ? remaining(historicalAgents, histAgent) : 0;

  let historicalVerdict: Verdict;
  if (!existed) {
    historicalVerdict = {
      decision: "BLOCK",
      checks: [{ id: "AGENT_EXISTED", ok: false, label: "The agent existed at the chosen time" }],
      reasons: [`Blocked (historical replay): ${agent.name} did not exist yet at ${new Date(atTime).toISOString()}.`],
    };
  } else {
    historicalVerdict = guardianCheck({
      agent: histAgent,
      owner,
      left: leftAtTime,
      service: svc,
      amount: input.amount,
      now: atTime,
      killSwitchPaused: pausedAtTime,
      agents: historicalAgents,
    });
  }

  const pausedNow = !!ks?.paused;
  const leftNow = remaining(mine, agent);
  const currentVerdict = guardianCheck({
    agent,
    owner,
    left: leftNow,
    service: svc,
    amount: input.amount,
    now,
    killSwitchPaused: pausedNow,
    agents: mine,
  });

  const historicalStatus: TimeMachineResult["historicalState"]["status"] = !existed
    ? "not_created"
    : pausedAtTime
      ? "kill_switched"
      : revokedAtTime
        ? "revoked"
        : agent.expiresAt <= atTime
          ? "expired"
          : !signedAtTime
            ? "unsigned"
            : "active";

  const currentStatus: TimeMachineResult["currentState"]["status"] = pausedNow
    ? "kill_switched"
    : agent.status === "revoked"
      ? "revoked"
      : agent.expiresAt <= now
        ? "expired"
        : "active";

  const differences: string[] = [];
  if (historicalVerdict.decision !== currentVerdict.decision) {
    differences.push(`Verdict changed from ${historicalVerdict.decision} (at ${new Date(atTime).toISOString()}) to ${currentVerdict.decision} (now).`);
  }
  const histFailed = new Set(historicalVerdict.checks.filter((c) => !c.ok).map((c) => c.id));
  const currFailed = new Set(currentVerdict.checks.filter((c) => !c.ok).map((c) => c.id));
  for (const id of currFailed) {
    if (!histFailed.has(id)) {
      const lbl = currentVerdict.checks.find((c) => c.id === id)?.label ?? id;
      differences.push(`Rule failed now but passed historically: ${id} (${lbl}).`);
    }
  }
  for (const id of histFailed) {
    if (!currFailed.has(id)) {
      const lbl = historicalVerdict.checks.find((c) => c.id === id)?.label ?? id;
      differences.push(`Rule failed historically but passes now: ${id} (${lbl}).`);
    }
  }
  if (leftAtTime !== leftNow) {
    differences.push(`Available budget changed from ${money(leftAtTime)} to ${money(leftNow)}.`);
  }
  if (differences.length === 0) {
    differences.push("Both historical and current policy states produce the exact same checks and outcome.");
  }

  return {
    ok: true,
    data: {
      simulationOnly: true,
      atTime,
      evaluatedAt: now,
      agentFoundAtTime: existed,
      historicalState: { status: historicalStatus, spentAtTime, allocatedAtTime, leftAtTime },
      currentState: { status: currentStatus, spentNow: agent.spent ?? 0, allocatedNow: allocated(mine, agent.id), leftNow },
      historicalVerdict,
      currentVerdict,
      differences,
    },
  };
}

/* ---------------------------------------------------------------- Immune System (SIMULATED) */

export type ImmuneAlert = {
  agentId: string;
  agentName: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  score: number;
  signals: string[];
  blockedCount: number;
  recentBlocked15m: number;
  blastRadius: { descendantIds: string[]; openEscrowOrderIds: string[] };
  recommendedAction: "MONITOR" | "PAUSE_AGENT" | "REVOKE_AGENT" | "KILL_SWITCH";
};

export function computeImmuneSystem(db: Db, owner: string, now: number) {
  const mine = db.agents.filter((a) => a.owner === owner);
  const myOrders = db.orders.filter((o) => o.owner === owner);
  const WINDOW_15M = 15 * 60_000;
  const alerts: ImmuneAlert[] = [];

  for (const agent of mine) {
    const orders = myOrders.filter((o) => o.agentId === agent.id);
    const blocked = orders.filter((o) => o.status === "BLOCKED");
    const recentBlocked = blocked.filter((o) => now - o.createdAt <= WINDOW_15M);
    const signals: string[] = [];
    let score = 0;

    if (blocked.length > 0) {
      score += Math.min(40, blocked.length * 15);
      signals.push(`${blocked.length} blocked purchase attempt${blocked.length > 1 ? "s" : ""} recorded.`);
    }
    if (recentBlocked.length >= 2) {
      score += 25;
      signals.push(`${recentBlocked.length} blocked attempts within the last 15 minutes (burst probing).`);
    }

    const failedIds = new Set(blocked.flatMap((o) => o.verdict.checks.filter((c) => !c.ok).map((c) => c.id)));
    if (failedIds.has("CATEGORY_ALLOWED") || failedIds.has("VENDOR_ALLOWED")) {
      score += 20;
      signals.push("Attempted out-of-scope category or unapproved vendor purchase.");
    }
    if (failedIds.has("AGENT_ACTIVE") || failedIds.has("NOT_EXPIRED") || failedIds.has("KILL_SWITCH_CLEAR")) {
      score += 25;
      signals.push("Attempted purchase while revoked, expired, or paused.");
    }

    const recentOrders = orders.filter((o) => now - o.createdAt <= 5 * 60_000);
    if (recentOrders.length >= 4) {
      score += 15;
      signals.push(`High velocity: ${recentOrders.length} purchase attempts in 5 minutes.`);
    }

    const refundedOrRejected = orders.filter((o) => o.status === "REFUNDED" || o.status === "REJECTED" || o.status === "DECLINED");
    if (refundedOrRejected.length >= 2) {
      score += 10;
      signals.push(`${refundedOrRejected.length} disputed/rejected/declined orders.`);
    }

    score = Math.min(100, score);
    if (score === 0) continue;

    const severity: ImmuneAlert["severity"] = score >= 75 ? "CRITICAL" : score >= 50 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW";
    const recommendedAction: ImmuneAlert["recommendedAction"] =
      severity === "CRITICAL" ? "KILL_SWITCH" : severity === "HIGH" ? "REVOKE_AGENT" : severity === "MEDIUM" ? "PAUSE_AGENT" : "MONITOR";

    const desc = descendantIds(mine, agent.id);
    const openEscrows = myOrders
      .filter((o) => (o.agentId === agent.id || desc.includes(o.agentId)) && ["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED"].includes(o.status))
      .map((o) => o.id);

    alerts.push({
      agentId: agent.id,
      agentName: agent.name,
      severity,
      score,
      signals,
      blockedCount: blocked.length,
      recentBlocked15m: recentBlocked.length,
      blastRadius: { descendantIds: desc, openEscrowOrderIds: openEscrows },
      recommendedAction,
    });
  }

  alerts.sort((a, b) => b.score - a.score);
  return {
    simulated: true as const,
    label: "SIMULATED" as const,
    note: "Rule-based anomaly counters computed from real order and Guardian history. Advisory only — never alters or bypasses Guardian rules.",
    asOf: now,
    totalBlockedAttempts: myOrders.filter((o) => o.status === "BLOCKED").length,
    alerts,
  };
}

/* ---------------------------------------------------------------- Dataset Sharing */

export function listOwnerOrVendorDatasets(db: Db, address: string, role: "owner" | "vendor"): DatasetShare[] {
  const all = db.datasets ?? [];
  if (role === "owner") return all.filter((d) => d.owner === address).sort((a, b) => b.sharedAt - a.sharedAt);
  // Vendors ONLY see active datasets explicitly authorized for their wallet.
  return all.filter((d) => d.vendor === address && d.status === "ACTIVE").sort((a, b) => b.sharedAt - a.sharedAt);
}

function projectScopedPayload(raw: string, fieldsAllowed: string[]): string {
  const trimmed = raw.trim().slice(0, 50_000);
  if (!trimmed) return "";
  const allowedLower = new Set(fieldsAllowed.map((f) => f.toLowerCase()));

  // JSON array of objects: strip unapproved fields cleanly.
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown[];
      if (Array.isArray(arr) && arr.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
        const projected = arr.map((row) => {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
            if (allowedLower.has(k.toLowerCase())) out[k] = v;
          }
          return out;
        });
        return JSON.stringify(projected, null, 2).slice(0, 50_000);
      }
    } catch {
      /* fall through to CSV/text */
    }
  }

  // CSV with header line: retain ONLY columns listed in fieldsAllowed.
  const lines = trimmed.split(/\r?\n/);
  if (lines.length >= 2 && lines[0].includes(",")) {
    const headers = lines[0].split(",").map((h) => h.trim());
    const keepIdx = headers
      .map((h, idx) => (allowedLower.has(h.toLowerCase()) ? idx : -1))
      .filter((idx) => idx >= 0);
    if (keepIdx.length > 0) {
      return lines
        .filter((l) => l.trim().length > 0)
        .map((line) => {
          const cols = line.split(",");
          return keepIdx.map((idx) => (cols[idx] ?? "").trim()).join(",");
        })
        .join("\n")
        .slice(0, 50_000);
    }
  }
  return trimmed;
}

export function createDatasetShare(
  db: Db,
  owner: string,
  input: { agentId?: string; vendor?: string; orderId?: string; title?: string; description?: string; fieldsAllowed?: unknown; content?: string },
  now: number,
  logOrderEvent?: (o: Order, type: string, payload: Record<string, string | number | boolean | null>) => void
): { ok: true; data: DatasetShare } | { ok: false; status: number; error: string } {
  const agent = db.agents.find((a) => a.id === input.agentId && a.owner === owner);
  if (!agent) return { ok: false, status: 404, error: "Pick one of your agents." };
  if (agent.status !== "active") return { ok: false, status: 409, error: "Revoked agents cannot authorize dataset shares." };
  const vendorAddr = String(input.vendor ?? "").toLowerCase().trim();
  const vendorAcct = db.accounts.find((a) => a.address === vendorAddr && a.role === "vendor");
  if (!vendorAcct) return { ok: false, status: 404, error: "Vendor account not found." };
  if (vendorAddr === owner) return { ok: false, status: 400, error: "Cannot share a dataset with yourself." };

  const title = cleanText(input.title ?? "", 80);
  const description = cleanText(input.description ?? "", 240);
  if (title.length < 3) return { ok: false, status: 400, error: "Give the dataset share a title." };

  const fieldsAllowed = (Array.isArray(input.fieldsAllowed) ? input.fieldsAllowed : [])
    .map((f) => cleanText(String(f ?? ""), 40))
    .filter(Boolean)
    .slice(0, 12);
  if (fieldsAllowed.length === 0) return { ok: false, status: 400, error: "Specify at least one allowed field or scope." };

  const content = String(input.content ?? title);
  const hasPayload = typeof input.content === "string" && input.content.trim().length > 0 && input.content !== title;
  const scopedPayload = hasPayload ? projectScopedPayload(input.content!, fieldsAllowed) : undefined;
  const share: DatasetShare = {
    id: `ds_${randomUUID().slice(0, 10)}`,
    owner,
    ...(input.orderId ? { orderId: input.orderId } : {}),
    agentId: agent.id,
    vendor: vendorAddr,
    vendorName: vendorAcct.org,
    title,
    description,
    sha256: sha256(content),
    sizeBytes: Buffer.byteLength(content, "utf8"),
    fieldsAllowed,
    ...(scopedPayload ? { scopedPayload } : {}),
    status: "ACTIVE",
    sharedAt: now,
  };
  (db.datasets ??= []).push(share);

  if (input.orderId && logOrderEvent) {
    const order = db.orders.find((o) => o.id === input.orderId && o.owner === owner && o.vendor === vendorAddr);
    if (order) logOrderEvent(order, "DATASET_SHARED", { datasetId: share.id, sha256: share.sha256, fields: fieldsAllowed.join("|") });
  }
  return { ok: true, data: share };
}

export function revokeDatasetShare(
  db: Db,
  owner: string,
  id: string,
  now: number,
  logOrderEvent?: (o: Order, type: string, payload: Record<string, string | number | boolean | null>) => void
): { ok: true; data: DatasetShare } | { ok: false; status: number; error: string } {
  const ds = (db.datasets ?? []).find((d) => d.id === id && d.owner === owner);
  if (!ds) return { ok: false, status: 404, error: "Dataset share not found." };
  if (ds.status === "REVOKED") return { ok: false, status: 409, error: "Dataset access is already revoked." };
  ds.status = "REVOKED";
  ds.revokedAt = now;
  delete ds.scopedPayload;
  if (ds.orderId && logOrderEvent) {
    const order = db.orders.find((o) => o.id === ds.orderId && o.owner === owner);
    if (order) logOrderEvent(order, "DATASET_REVOKED", { datasetId: ds.id, sha256: ds.sha256 });
  }
  return { ok: true, data: ds };
}
