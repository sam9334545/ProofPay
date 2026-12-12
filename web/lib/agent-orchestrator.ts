import { agentVerifyAndSettleOrder, executeAutonomousAgentRun, type AgentRunResult } from "@/lib/agent-runner";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { cleanText, CURRENCY, money, remaining, type Agent } from "@/lib/agents";
import { MAX_INPUT_CHARS, type Order } from "@/lib/market";
import { sha256 } from "@/lib/hashchain-sync";
import { actOnOrder, cancelNegotiation, delegateHelper, listable, ownerAgents, startNegotiation, vendorBadges } from "@/lib/market-ops";
import { scoreParts } from "@/lib/negotiate";
import { cleanCsv } from "@/lib/demo-market";

/** Most helpers one agent hires for one job, and the share of its free budget it keeps back. */
const MAX_HELPERS = 3;
const RESERVE = 0.1;

export type JobPart = { task: string; helperId?: string; helperName?: string; budget?: number };
export type PartResult = {
  task: string;
  helper?: { id: string; name: string; budget: number };
  outcome: AgentRunResult["outcome"] | "NOT_HIRED";
  detail: string;
  vendor?: string;
  price?: number;
  orderId?: string;
  status?: Order["status"];
  released: boolean;
  delivered: boolean;
  /** The money is locked and the vendor has the file; the vendor has not delivered yet. */
  waitingForVendor?: boolean;
  /** Plain-words reason this part got its own helper (shown to the owner). */
  why?: string;
  /** What really happened on the way to this purchase, for the step-by-step view. */
  mission?: Mission;
};
export type Mission = {
  market: { sellers: number; withinBudget: number; tooExpensive: number; budget: number; unverified?: number };
  /** The sellers that just missed the shortlist, and their score. */
  nextBest?: { vendorName: string; score: number }[];
  threads: { score?: { price: number; speed: number; record: number }; hours?: number; rating?: number; jobs?: number; vendorName: string; ask: number; price?: number; state: string; chosen: boolean; reason: string; rounds: { from: "buyer" | "vendor"; price: number }[] }[];
  why?: string;
  checks: { label: string; ok: boolean }[];
  record: { type: string; actor: string; hash: string; prevHash: string }[];
  /** A test-network transaction for this order, only if one really exists. */
  txHash?: string;
  cleaned?: { before: number; after: number };
};
export type JobResult = {
  agentId: string;
  agentName: string;
  job: string;
  delegated: boolean;
  parts: PartResult[];
  summary: string;
  needsOwner: boolean;
  file?: { name: string; size: number };
  /** Where the money went: the owner can see exactly how the agent's budget was divided. */
  budget: { agentBudget: number; free: number; jobBudget: number; perHelper: number; kept: number };
};

/** Pulls "for 1000 rupees", "₹1,000", "budget 1000" out of the job text. Returns the amount and the job without it. */
export function parseJobBudget(job: string): { amount: number | null; text: string } {
  const re = /(?:(?:for|with|within|under|budget(?: is| of)?|upto|up to)\s+)?(?:(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|₹))/i;
  const m = job.match(re);
  const bare = job.match(/\bbudget(?: is| of)?\s+([\d,]+(?:\.\d+)?)/i);
  const hit = m ?? bare;
  if (!hit) return { amount: null, text: job };
  const n = Number((hit[1] ?? hit[2] ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? { amount: n, text: cleanText(job.replace(hit[0], " "), 400) } : { amount: null, text: job };
}

/** Splits "clean the data and write a summary, then make a video" into separate jobs. Pure, so it is easy to test. */
export function splitJob(job: string): string[] {
  const parts = cleanText(job, 400)
    .split(/\s*(?:;|,|\+|\band then\b|\bthen\b|\band\b|\balso\b)\s*/i)
    .map((p) => cleanText(p, 120))
    .filter((p) => p.length >= 4);
  const unique = [...new Set(parts.map((p) => p.toLowerCase()))].map((l) => parts.find((p) => p.toLowerCase() === l)!);
  return unique.length ? unique.slice(0, MAX_HELPERS) : [cleanText(job, 120)];
}

/**
 * Each helper gets an equal share of the job's budget. When the owner named an amount, all of it goes to the job
 * (the rest of the agent's money stays untouched anyway). When no amount was named the agent keeps a tenth back.
 */
export function shareOut(budget: number, count: number, reserve = 0): number {
  if (count < 1 || budget <= 0) return 0;
  return Math.floor((budget * (1 - reserve)) / count);
}

/** A sample delivery for the labelled [DEMO] vendors only: it is clearly synthetic. */
const DEMO_DELIVERY = { name: "demo_result.csv", text: "id,name,email\n1,Sample User 1,user1@example.com\n2,Sample User 2,user2@example.com\n" };

async function demoDeliver(owner: string, orderId: string): Promise<boolean> {
  if (process.env.DEMO_MODE !== "1") return false;
  return runWithDbAndAnchor(true, (db, now) => {
    const o = db.orders.find((x) => x.id === orderId && x.owner === owner);
    const svc = o && db.services.find((sv) => sv.id === o.serviceId);
    // Same rule as the guided demo: only labelled [DEMO] vendors' own listings, and only when demo mode is on.
    const acct = o && db.accounts.find((a) => a.address === o.vendor && a.role === "vendor");
    if (!o || !svc?.demo || !acct?.demo) return false;
    if (o.status !== "PENDING" && o.status !== "ACCEPTED") return false;
    const vendor = { address: o.vendor, role: "vendor" as const };
    if (o.status === "PENDING") {
      const a = actOnOrder(db, vendor, o.id, "accept", {}, now);
      if (!a.ok) return false;
    }
    // With a buyer's CSV the demo seller really cleans it; otherwise it sends the labelled sample.
    const cleaned = o.input && /\.csv$/i.test(o.input.name) ? cleanCsv(o.input.text) : null;
    const work = cleaned && cleaned.after > 0 ? { name: "demo_cleaned.csv", text: cleaned.text } : DEMO_DELIVERY;
    return actOnOrder(db, vendor, o.id, "submit", work, now + 1).ok;
  });
}

/** Hands the owner's file to the vendor with the order. Only the order's owner and vendor can ever read it. */
async function attachInput(owner: string, orderId: string, file: { name: string; text: string }): Promise<void> {
  await runWithDbAndAnchor(true, (db, now) => {
    const o = db.orders.find((x) => x.id === orderId && x.owner === owner);
    if (o) o.input = { name: file.name, size: file.text.length, sha256: sha256(file.text), text: file.text, attachedAt: now };
  });
}

/** Shortlists three sellers for this buyer and bargains with each. No deal means the agent shops the normal way. */
async function bargain(owner: string, buyerId: string, task: string, budget: number, prefer?: string) {
  return runWithDbAndAnchor(true, (db, now) => {
    const res = startNegotiation(db, { address: owner, role: "owner" }, { agentId: buyerId, task, ...(budget > 0 ? { ceiling: budget } : {}), prefer }, now);
    if (!res.ok) return null;
    const n = res.data;
    const category = n.category;
    const all = db.services.filter((s) => s.active && s.category === category && s.vendor !== owner);
    const listed = listable(db, all);
    const badges = vendorBadges(db);
    const parts = (s: (typeof listed)[number]) => scoreParts(s, badges.get(s.vendor), n.ceiling);
    const picked = new Set(n.threads.map((t) => t.serviceId));
    const nextBest = listed
      .filter((s) => !picked.has(s.id) && (s.floorPrice ?? s.price) <= n.ceiling)
      .map((s) => { const p = parts(s); return { vendorName: s.vendorName, score: Math.round(p.price + p.speed + p.record) }; })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const withinBudget = listed.filter((s) => (s.floorPrice ?? s.price) <= n.ceiling).length;
    const mission: Mission = {
      market: { sellers: all.length, withinBudget, tooExpensive: listed.length - withinBudget, budget: n.ceiling, unverified: all.length - listed.length },
      nextBest,
      threads: n.threads.map((t) => {
        const svc = listed.find((s) => s.id === t.serviceId);
        const p = svc ? parts(svc) : undefined;
        return { ...(p ? { score: { price: Math.round(p.price), speed: Math.round(p.speed), record: Math.round(p.record) } } : {}), ...(svc ? { hours: svc.turnaroundHours } : {}), ...(svc?.sample ? { rating: svc.sample.rating, jobs: svc.sample.jobs } : {}), vendorName: t.vendorName, ask: t.ask, ...(t.price !== undefined ? { price: t.price } : {}), state: t.state, chosen: n.chosen?.serviceId === t.serviceId, reason: t.reason, rounds: t.rounds.map((r) => ({ from: r.from, price: r.price })) };
      }),
      why: n.why,
      checks: [],
      record: [],
    };
    const c = n.status === "AGREED" ? n.chosen : undefined;
    // A named vendor that did not agree is left to the normal path, which only looks at that vendor.
    const usable = c && (!prefer || c.vendor === prefer);
    if (!usable) {
      if (n.status !== "FAILED") cancelNegotiation(db, { address: owner, role: "owner" }, n.id);
      return { mission, deal: undefined };
    }
    const negotiable = db.services.find((s) => s.id === c.serviceId)?.floorPrice !== undefined;
    if (!negotiable) cancelNegotiation(db, { address: owner, role: "owner" }, n.id);
    return { mission, deal: { serviceId: c.serviceId, price: c.price, reason: n.why ?? "Best deal of the three.", ...(negotiable ? { negotiationId: n.id } : {}) } };
  });
}

/** Adds the Guardian's checks and the hash-chained record of the order to what the owner is shown. */
async function proofOf(owner: string, orderId: string | undefined, base: Mission | undefined): Promise<Mission | undefined> {
  if (!base || !orderId) return base;
  return runWithDbAndAnchor(false, (db) => {
    const o = db.orders.find((x) => x.id === orderId && x.owner === owner);
    if (!o) return base;
    const tx = o.anchors?.filter((a) => a.network === "base-sepolia").at(-1)?.tx;
    const cleaned = o.input && /\.csv$/i.test(o.input.name) && o.deliverable?.name === "demo_cleaned.csv" ? cleanCsv(o.input.text) : null;
    return {
      ...base,
      checks: (o.verdict?.checks ?? []).map((c) => ({ label: c.label, ok: c.ok })),
      record: db.events.filter((e) => e.orderId === orderId).map((e) => ({ type: e.type, actor: e.actor, hash: e.hash, prevHash: e.prevHash })),
      ...(tx ? { txHash: tx } : {}),
      ...(cleaned ? { cleaned: { before: cleaned.before, after: cleaned.after } } : {}),
    };
  });
}

async function finish(owner: string, helperId: string, run: AgentRunResult, review = false): Promise<{ delivered: boolean; released: boolean; status?: Order["status"] }> {
  const order = run.order;
  if (!order || run.outcome !== "FUNDED_ON_CHAIN_READY") return { delivered: false, released: false, status: order?.status };
  const delivered = await demoDeliver(owner, order.id);
  if (!delivered) return { delivered: false, released: false, status: order.status };
  if (review) return { delivered: true, released: false, status: "SUBMITTED" };
  const settled = await agentVerifyAndSettleOrder(helperId, owner, order.id);
  return settled.ok ? { delivered: true, released: settled.action === "released", status: settled.order.status } : { delivered: true, released: false, status: order.status };
}

export type JobOptions = {
  file?: { name?: unknown; text?: unknown };
  /** Org name or wallet address of the vendor the owner wants the job to go to. */
  vendor?: unknown;
  /** The owner chose to go on without a file. */
  noFile?: boolean;
  /** Treat the whole text as one job: never split it into parts for several helpers. */
  single?: boolean;
  /** Stop after delivery and let the owner read the work before the seller is paid. */
  review?: boolean;
};
export type NeedsFile = { needsFile: true; agentName: string; ask: string };

/** Does this job sound like it is about a file or data the agent has to hand over? */
export const jobNeedsFile = (job: string) => /\b(file|csv|data|dataset|spreadsheet|sheet|document|doc|text|transcript)\b/i.test(job);

/** Checks an uploaded text file. Returns the cleaned file or a plain reason. */
export function cleanUpload(raw: JobOptions["file"]): { ok: true; name: string; text: string } | { ok: false; error: string } {
  const text = typeof raw?.text === "string" ? raw.text : "";
  if (!text.trim()) return { ok: false, error: "The file is empty." };
  if (text.length > MAX_INPUT_CHARS) return { ok: false, error: `That file is too big for this demo (${Math.round(MAX_INPUT_CHARS / 1000)} KB at most).` };
  if (text.includes("\u0000")) return { ok: false, error: "Only plain text files (like CSV, TXT or JSON) can be sent." };
  const name = cleanText(typeof raw?.name === "string" ? raw.name : "", 80).replace(/[\\/]/g, "_") || "file.txt";
  return { ok: true, name, text };
}

/**
 * The whole job, on the agent. It decides whether to hire helpers, gives each one a smaller signed budget,
 * lets each shop and buy inside its own limits, and reports back. The owner only reads the result.
 * Every limit is still enforced: the parent's signed limits, the Guardian on every purchase, and escrow.
 */
export async function executeWholeJob(agentId: string, owner: string, jobText: string, opts: JobOptions = {}): Promise<JobResult | NeedsFile | { error: string; status: number }> {
  const job = cleanText(jobText, 400);
  if (!job) return { error: "Tell the agent what the job is.", status: 400 };
  const file = opts.file ? cleanUpload(opts.file) : null;
  if (file && !file.ok) return { error: file.error, status: 400 };

  const prep = await runWithDbAndAnchor(false, (db, now) => {
    const mine = ownerAgents(db, owner);
    const agent = mine.find((a) => a.id === agentId);
    if (!agent) return { ok: false as const, error: "Agent not found.", status: 404 };
    if (db.killSwitch?.[owner]?.paused) return { ok: false as const, error: "Your emergency kill switch is active.", status: 409 };
    if (agent.status !== "active" || agent.expiresAt <= now) return { ok: false as const, error: `${agent.name} is not active.`, status: 409 };
    if (!agent.capsule) return { ok: false as const, error: "Sign this agent's limits first.", status: 409 };
    return { ok: true as const, agent: structuredClone(agent), free: remaining(mine, agent) };
  });
  if (!prep.ok) return { error: prep.error, status: prep.status };
  const { agent, free } = prep;

  // The agent asks for the file it needs before it goes anywhere.
  if (!file && !opts.noFile && jobNeedsFile(job)) {
    return { needsFile: true, agentName: agent.name, ask: `I need your file for this job. Please upload it (a text file such as CSV, TXT or JSON, up to ${Math.round(MAX_INPUT_CHARS / 1000)} KB), then I will pick a vendor and send it.` };
  }
  let vendorAddr: string | undefined;
  const want = typeof opts.vendor === "string" ? cleanText(opts.vendor, 80).toLowerCase() : "";
  if (want) {
    vendorAddr = await runWithDbAndAnchor(false, (db) => {
      const hit = db.accounts.find((a) => a.role === "vendor" && (a.address.toLowerCase() === want || a.org.toLowerCase().includes(want)) && db.services.some((sv) => sv.vendor === a.address && sv.active));
      return hit?.address;
    });
    if (!vendorAddr) return { error: `I could not find a vendor called "${cleanText(String(opts.vendor), 40)}" with a listing. Check the name, or leave it empty to let the agent choose.`, status: 404 };
  }
  const runOpts = { autoFund: true, ...(vendorAddr ? { vendor: vendorAddr } : {}) };

  const stated = parseJobBudget(job);
  const jobBudget = Math.min(stated.amount ?? free, free);
  const tasks = opts.single ? [stated.text || job] : splitJob(stated.text || job);
  // With a stated amount the agent always hires: each helper gets only what its part needs, and the rest stays safe.
  const canHire = (tasks.length > 1 || stated.amount !== null) && !!agent.capsule && agent.status === "active";
  const parts: PartResult[] = [];
  const share = canHire ? shareOut(jobBudget, tasks.length, stated.amount === null ? RESERVE : 0) : 0;
  const why = (n: number) =>
    n > 1
      ? `This part is separate work, so it got its own helper with only ${money(share)} ${CURRENCY}. If this helper goes wrong, the loss is capped there.`
      : `The agent hired a helper for this job and gave it only ${money(share)} ${CURRENCY}. The rest of ${agent.name}'s budget stays untouched and safe.`;

  if (!canHire) {
    const found = await bargain(owner, agent.id, job, jobBudget, vendorAddr);
    const run = await executeAutonomousAgentRun(agent.id, owner, { goal: job, ...runOpts, deal: found?.deal });
    if (file?.ok && run.order) await attachInput(owner, run.order.id, file);
    const fin = await finish(owner, agent.id, run, opts.review);
    const mission = await proofOf(owner, run.order?.id, found?.mission);
    parts.push({ ...partOf(job, undefined, run, fin), ...(mission ? { mission } : {}) });
  } else {
    for (const [i, task] of tasks.entries()) {
      const hired = share >= 1
        ? await runWithDbAndAnchor(true, (db, now) => delegateHelper(db, owner, agent.id, { name: `${agent.name} · helper ${i + 1}`.slice(0, 30), task, budget: share, perTxCap: share }, now))
        : null;
      if (!hired || !hired.ok) {
        parts.push({ task, outcome: "NOT_HIRED", detail: hired ? hired.error : "Not enough budget left to hire a helper for this part.", released: false, delivered: false });
        continue;
      }
      const helper: Agent = hired.data;
      const found = await bargain(owner, helper.id, task, share, vendorAddr);
      const run = await executeAutonomousAgentRun(helper.id, owner, { goal: task, ...runOpts, maxPrice: share, deal: found?.deal });
      if (file?.ok && run.order) await attachInput(owner, run.order.id, file);
      const fin = await finish(owner, helper.id, run, opts.review);
      const mission = await proofOf(owner, run.order?.id, found?.mission);
      parts.push({ ...partOf(task, { id: helper.id, name: helper.name, budget: share }, run, fin), why: why(tasks.length), ...(mission ? { mission } : {}) });
    }
  }

  const done = parts.filter((p) => p.released).length;
  const needsOwner = parts.some((p) => p.outcome === "AWAITING_OWNER_REVIEW" || (p.outcome === "FUNDED_ON_CHAIN_READY" && !p.released));
  const hiredCount = parts.filter((p) => p.helper).length;
  const given = hiredCount * share;
  const kept = Math.max(0, Math.round((free - given) * 100) / 100);
  const summary =
    `${agent.name} ${canHire ? `hired ${hiredCount} helper${hiredCount === 1 ? "" : "s"} and gave ${hiredCount === 1 ? "it" : "each"} ${money(share)} ${CURRENCY} for this job` : "took the job itself"}. ` +
    `${done} of ${parts.length} part(s) delivered and paid. ` +
    (parts.some((p) => p.waitingForVendor) ? "The vendor has the file and the money is locked; waiting for their delivery. " : "") +
    (needsOwner && !parts.some((p) => p.waitingForVendor) ? "Some parts are waiting for you in Orders. " : "") +
    `${money(kept)} ${CURRENCY} stays untouched in ${agent.name}'s budget.`;
  return { agentId: agent.id, agentName: agent.name, job, delegated: canHire, parts, summary, needsOwner, ...(file?.ok ? { file: { name: file.name, size: file.text.length } } : {}), budget: { agentBudget: agent.budget, free, jobBudget, perHelper: share, kept } };
}

function partOf(task: string, helper: PartResult["helper"], run: AgentRunResult, fin: { delivered: boolean; released: boolean; status?: Order["status"] }): PartResult {
  return {
    task,
    ...(helper ? { helper } : {}),
    outcome: run.outcome,
    detail: run.decisionReason || run.steps.at(-1)?.detail || "",
    ...(run.selectedService ? { vendor: run.selectedService.vendorName, price: run.order?.amount ?? run.selectedService.price } : {}),
    ...(run.order ? { orderId: run.order.id } : {}),
    ...(fin.status ? { status: fin.status } : {}),
    released: fin.released,
    delivered: fin.delivered,
    waitingForVendor: run.outcome === "FUNDED_ON_CHAIN_READY" && !fin.delivered,
  };
}
