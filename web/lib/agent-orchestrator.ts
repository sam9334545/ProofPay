import { agentVerifyAndSettleOrder, executeAutonomousAgentRun, type AgentRunResult } from "@/lib/agent-runner";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { cleanText, CURRENCY, money, remaining, type Agent } from "@/lib/agents";
import { MAX_INPUT_CHARS, type Order } from "@/lib/market";
import { sha256 } from "@/lib/hashchain-sync";
import { actOnOrder, delegateHelper, ownerAgents } from "@/lib/market-ops";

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
  links?: string[];
  brief?: string;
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

/** A sample delivery for labelled [DEMO] vendors only (real uploaded CSV is deduplicated; non-data jobs get concise DEMO text). */
const DEMO_DELIVERY = { name: "demo_result.csv", text: "id,name,email\n1,Sample User 1,user1@example.com\n2,Sample User 2,user2@example.com\n" };

function buildDemoDeliverable(o: Order): { name: string; text: string } {
  if (o.category === "DATA_PROCESSING") {
    const raw = o.input?.text?.trim();
    if (raw && raw.includes("\n")) {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const seen = new Set<string>();
      const cleaned = lines.filter((line, idx) => idx === 0 || (!seen.has(line.toLowerCase()) && !!seen.add(line.toLowerCase())));
      if (cleaned.length >= 2) {
        const base = (o.input?.name || "dataset.csv").replace(/[^\w.-]/g, "_");
        return { name: `cleaned_${base}`, text: `${cleaned.join("\n")}\n` };
      }
    }
    return DEMO_DELIVERY;
  }
  const refLine = o.input?.links?.length ? `Reference links reviewed: ${o.input.links.join(", ")}\n` : "";
  const briefLine = o.input?.brief ? `Brief applied: ${o.input.brief}\n` : "";
  return {
    name: `${o.category.toLowerCase()}_demo_delivery.txt`,
    text: `[DEMO DELIVERABLE · ${o.vendorName}]\nTask: ${o.task}\n${briefLine}${refLine}Status: Completed synthetic demo output for verification.\n`,
  };
}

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
    return actOnOrder(db, vendor, o.id, "submit", buildDemoDeliverable(o), now + 1).ok;
  });
}

/** Hands the owner's inputs (file, links, and/or brief) to the vendor with the order. Only the order's owner and vendor can ever read them. */
async function attachInput(
  owner: string,
  orderId: string,
  inputs: { file?: { name: string; text: string } | null; links?: string[]; brief?: string }
): Promise<void> {
  const hasFile = !!inputs.file;
  const hasLinks = !!inputs.links?.length;
  const hasBrief = !!inputs.brief;
  if (!hasFile && !hasLinks && !hasBrief) return;
  await runWithDbAndAnchor(true, (db, now) => {
    const o = db.orders.find((x) => x.id === orderId && x.owner === owner);
    if (!o) return;
    o.input = {
      ...(inputs.file ? { name: inputs.file.name, size: inputs.file.text.length, sha256: sha256(inputs.file.text), text: inputs.file.text } : {}),
      ...(hasLinks ? { links: inputs.links } : {}),
      ...(hasBrief ? { brief: inputs.brief } : {}),
      attachedAt: now,
    };
  });
}

async function finish(owner: string, helperId: string, run: AgentRunResult): Promise<{ delivered: boolean; released: boolean; status?: Order["status"] }> {
  const order = run.order;
  if (!order || run.outcome !== "FUNDED_ON_CHAIN_READY") return { delivered: false, released: false, status: order?.status };
  const delivered = await demoDeliver(owner, order.id);
  if (!delivered) return { delivered: false, released: false, status: order.status };
  const settled = await agentVerifyAndSettleOrder(helperId, owner, order.id);
  return settled.ok ? { delivered: true, released: settled.action === "released", status: settled.order.status } : { delivered: true, released: false, status: order.status };
}

export type JobNeed = "file" | "link" | "brief";
export type JobOptions = {
  file?: { name?: unknown; text?: unknown };
  /** One or more http(s) links (Drive, YouTube, Figma, repo) needed for the job. */
  links?: unknown;
  /** Short project brief / goals / tone / questions answered for the vendor. */
  brief?: unknown;
  /** Org name or wallet address of the vendor the owner wants the job to go to. */
  vendor?: unknown;
  /** The owner chose to go on without a file. */
  noFile?: boolean;
  /** The owner chose to go on without extra inputs (file, link, or brief). */
  noInput?: boolean;
};
export type NeedsInput = { needsFile: boolean; needsInput: true; needs: JobNeed[]; agentName: string; ask: string };
export type NeedsFile = NeedsInput;

const FILE_NEED_RE = /\b(file|csv|data|dataset|spreadsheet|sheet|document|doc|text|transcript|json|rows|duplicates|dedupe|deduplicate)\b/i;
const LINK_NEED_RE = /\b(video|reel|clip|audio|podcast|youtube|drive|figma|website|site|url|link|repo|github|thumbnail|poster|image|photo)\b/i;
const BRIEF_NEED_RE = /\b(summarize|summary|write|article|blog|post|copy|pitch|translate|translation|research|competitor|analysis|report|campaign|design|logo)\b/i;

/** Deterministic job-input classifier: asks only for what the job actually needs (file, link, brief, or nothing). */
export function classifyJobNeeds(job: string): { needs: JobNeed[]; needsFile: boolean; ask: string } {
  const needs: JobNeed[] = [];
  if (FILE_NEED_RE.test(job)) needs.push("file");
  if (LINK_NEED_RE.test(job)) needs.push("link");
  if (BRIEF_NEED_RE.test(job)) needs.push("brief");

  const prompts: string[] = [];
  if (needs.includes("file")) {
    prompts.push(`upload your file (CSV, TXT, or JSON, up to ${Math.round(MAX_INPUT_CHARS / 1000)} KB)`);
  }
  if (needs.includes("link")) {
    prompts.push("paste any reference link (Drive, YouTube, Figma, or repo URL)");
  }
  if (needs.includes("brief")) {
    prompts.push("add a short brief (audience, tone, or key goals)");
  }
  const ask =
    prompts.length === 0
      ? ""
      : needs.length === 1 && needs[0] === "file"
        ? `I need your file for this job. Please upload it (a text file such as CSV, TXT or JSON, up to ${Math.round(MAX_INPUT_CHARS / 1000)} KB), then I will pick a vendor and send it.`
        : `To run this accurately, please ${prompts.join(" and ")}, then I will pick a vendor and send it.`;
  return { needs, needsFile: needs.includes("file"), ask };
}

/** Does this job sound like it is about a file or data the agent has to hand over? */
export const jobNeedsFile = (job: string) => classifyJobNeeds(job).needsFile;

/** Sanitizes and validates http(s) links provided with a job. */
export function cleanLinks(raw: unknown): { ok: true; links: string[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, links: [] };
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[\s,]+/) : null;
  if (!list) return { ok: false, error: "Links must be a list of web URLs." };
  const cleaned: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 300) return { ok: false, error: "A link URL must be 300 characters or fewer." };
    try {
      const u = new URL(trimmed);
      if (u.protocol !== "https:" && u.protocol !== "http:") {
        return { ok: false, error: "Links must start with https:// or http://." };
      }
      if (!cleaned.includes(u.toString())) cleaned.push(u.toString());
    } catch {
      return { ok: false, error: `That link does not look like a valid URL: ${trimmed.slice(0, 40)}` };
    }
    if (cleaned.length >= 5) break;
  }
  return { ok: true, links: cleaned };
}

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
export async function executeWholeJob(agentId: string, owner: string, jobText: string, opts: JobOptions = {}): Promise<JobResult | NeedsInput | { error: string; status: number }> {
  const job = cleanText(jobText, 400);
  if (!job) return { error: "Tell the agent what the job is.", status: 400 };
  const file = opts.file ? cleanUpload(opts.file) : null;
  if (file && !file.ok) return { error: file.error, status: 400 };
  const parsedLinks = cleanLinks(opts.links);
  if (!parsedLinks.ok) return { error: parsedLinks.error, status: 400 };
  const brief = typeof opts.brief === "string" ? cleanText(opts.brief, 2000) : "";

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

  // Ask only for what this kind of job genuinely needs (file, link, and/or brief), unless skipped.
  const spec = classifyJobNeeds(job);
  const missing = spec.needs.filter(
    (need) =>
      (need === "file" && !file) ||
      (need === "link" && parsedLinks.links.length === 0) ||
      (need === "brief" && !brief)
  );
  if (missing.length > 0 && !opts.noFile && !opts.noInput) {
    return { needsFile: missing.includes("file"), needsInput: true, needs: missing, agentName: agent.name, ask: spec.ask };
  }
  const orderInputs = { file: file?.ok ? file : null, links: parsedLinks.links, brief: brief || undefined };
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
  const tasks = splitJob(stated.text || job);
  // With a stated amount the agent always hires: each helper gets only what its part needs, and the rest stays safe.
  const canHire = (tasks.length > 1 || stated.amount !== null) && !!agent.capsule && agent.status === "active";
  const parts: PartResult[] = [];
  const share = canHire ? shareOut(jobBudget, tasks.length, stated.amount === null ? RESERVE : 0) : 0;
  const why = (n: number) =>
    n > 1
      ? `This part is separate work, so it got its own helper with only ${money(share)} ${CURRENCY}. If this helper goes wrong, the loss is capped there.`
      : `The agent hired a helper for this job and gave it only ${money(share)} ${CURRENCY}. The rest of ${agent.name}'s budget stays untouched and safe.`;

  if (!canHire) {
    const run = await executeAutonomousAgentRun(agent.id, owner, { goal: job, ...runOpts });
    if (run.order) await attachInput(owner, run.order.id, orderInputs);
    const fin = await finish(owner, agent.id, run);
    parts.push(partOf(job, undefined, run, fin));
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
      const run = await executeAutonomousAgentRun(helper.id, owner, { goal: task, ...runOpts, maxPrice: share });
      if (run.order) await attachInput(owner, run.order.id, orderInputs);
      const fin = await finish(owner, helper.id, run);
      parts.push({ ...partOf(task, { id: helper.id, name: helper.name, budget: share }, run, fin), why: why(tasks.length) });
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
    (parts.some((p) => p.waitingForVendor) ? "The vendor has your inputs and the money is locked; waiting for their delivery. " : "") +
    (needsOwner && !parts.some((p) => p.waitingForVendor) ? "Some parts are waiting for you in Orders. " : "") +
    `${money(kept)} ${CURRENCY} stays untouched in ${agent.name}'s budget.`;
  return {
    agentId: agent.id,
    agentName: agent.name,
    job,
    delegated: canHire,
    parts,
    summary,
    needsOwner,
    ...(file?.ok ? { file: { name: file.name, size: file.text.length } } : {}),
    ...(parsedLinks.links.length ? { links: parsedLinks.links } : {}),
    ...(brief ? { brief } : {}),
    budget: { agentBudget: agent.budget, free, jobBudget, perHelper: share, kept },
  };
}

function partOf(task: string, helper: PartResult["helper"], run: AgentRunResult, fin: { delivered: boolean; released: boolean; status?: Order["status"] }): PartResult {
  return {
    task,
    ...(helper ? { helper } : {}),
    outcome: run.outcome,
    detail: run.decisionReason || run.steps.at(-1)?.detail || "",
    ...(run.selectedService ? { vendor: run.selectedService.vendorName, price: run.selectedService.price } : {}),
    ...(run.order ? { orderId: run.order.id } : {}),
    ...(fin.status ? { status: fin.status } : {}),
    released: fin.released,
    delivered: fin.delivered,
    waitingForVendor: run.outcome === "FUNDED_ON_CHAIN_READY" && !fin.delivered,
  };
}
