"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Mission, type MissionData } from "@/components/dashboard/mission";
import { CURRENCY, money } from "@/lib/agents";
import { api } from "@/lib/market-client";

type Part = {
  task: string;
  helper?: { id: string; name: string; budget: number };
  outcome: string;
  detail: string;
  vendor?: string;
  price?: number;
  orderId?: string;
  status?: string;
  released: boolean;
  delivered: boolean;
  waitingForVendor?: boolean;
  why?: string;
  mission?: MissionData;
};
export type JobView = {
  agentName: string;
  job: string;
  delegated: boolean;
  parts: Part[];
  summary: string;
  needsOwner: boolean;
  file?: { name: string; size: number };
  links?: string[];
  brief?: string;
  budget: { agentBudget: number; free: number; jobBudget: number; perHelper: number; kept: number };
};

const OUTCOME: Record<string, string> = {
  FUNDED_ON_CHAIN_READY: "Money locked in escrow",
  AWAITING_OWNER_REVIEW: "Waiting for you",
  BLOCKED_BY_GUARDIAN: "Blocked by the Guardian",
  NO_MATCH: "No fitting vendor",
  PRECHECK_FAILED: "Could not start",
  NOT_HIRED: "No helper hired",
};

/** A short, plain log of what the agent did. No jargon: the details are one click away. */
function logLines(res: JobView): { text: string; tone: "ok" | "wait" | "bad" }[] {
  const out: { text: string; tone: "ok" | "wait" | "bad" }[] = [{ text: `Got the job: ${res.job}`, tone: "ok" }];
  if (res.file) out.push({ text: `Attached your file ${res.file.name}`, tone: "ok" });
  if (res.links?.length) out.push({ text: `Attached ${res.links.length} reference link(s)`, tone: "ok" });
  if (res.brief) out.push({ text: "Attached your brief / notes", tone: "ok" });
  for (const p of res.parts) {
    if (p.outcome === "NOT_HIRED" || p.outcome === "NO_MATCH" || p.outcome === "PRECHECK_FAILED") {
      out.push({ text: p.detail || OUTCOME[p.outcome] || "Could not start", tone: "bad" });
      continue;
    }
    if (p.outcome === "BLOCKED_BY_GUARDIAN") {
      out.push({ text: `The Guardian blocked a purchase: ${p.detail}`, tone: "bad" });
      continue;
    }
    if (p.vendor) out.push({ text: `Chose ${p.vendor} (${money(p.price ?? 0)} ${CURRENCY})`, tone: "ok" });
    if (p.outcome === "AWAITING_OWNER_REVIEW") out.push({ text: "Waiting for your OK in Orders", tone: "wait" });
    if (p.outcome === "FUNDED_ON_CHAIN_READY") out.push({ text: "Money locked safely in escrow", tone: "ok" });
    if (p.waitingForVendor) out.push({ text: `Waiting for ${p.vendor ?? "the vendor"} to deliver`, tone: "wait" });
    if (p.delivered) out.push({ text: "Work delivered and checked", tone: "ok" });
    if (p.released) out.push({ text: `Paid ${p.vendor ?? "the vendor"}`, tone: "ok" });
  }
  return out;
}

/** One box: tell the agent the whole job (and what to spend). It hires helpers, splits the money and reports back. */
export function AgentJob({ agentId, agentName, budgetLeft, onDone }: { agentId: string; agentName: string; budgetLeft: number; onDone?: () => void }) {
  const [job, setJob] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<JobView | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [linksText, setLinksText] = useState("");
  const [brief, setBrief] = useState("");
  const [vendor, setVendor] = useState("");
  const [ask, setAsk] = useState("");
  const [needs, setNeeds] = useState<("file" | "link" | "brief")[]>([]);
  const [noFile, setNoFile] = useState(false);
  const [watching, setWatching] = useState(false);

  const pick = async (f: File | undefined) => {
    setErr("");
    if (!f) return setFile(null);
    if (f.size > 100_000) return setErr("That file is too big for this demo (100 KB at most).");
    const text = await f.text();
    if (text.includes("\u0000")) return setErr("Only plain text files (like CSV, TXT or JSON) can be sent.");
    setFile({ name: f.name, text });
    setAsk("");
  };

  const run = async () => {
    setBusy(true);
    setErr("");
    setRes(null);
    setAsk("");
    // Demo mode only: fills the marketplace with 100 labelled [DEMO] sellers. Elsewhere it is refused and ignored.
    await api("/api/market/demo/scenario", { body: { step: "market" } });
    setNeeds([]);
    const links = linksText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    const r = await api<JobView | { needsFile?: boolean; needsInput: true; needs?: ("file" | "link" | "brief")[]; ask: string }>(`/api/market/agents/${agentId}/job`, {
      body: {
        job,
        ...(file ? { file } : {}),
        ...(links.length ? { links } : {}),
        ...(brief.trim() ? { brief: brief.trim() } : {}),
        ...(vendor.trim() ? { vendor: vendor.trim() } : {}),
        ...(noFile ? { noFile: true, noInput: true } : {}),
      },
    });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    if ("ask" in r.data) {
      setNeeds(r.data.needs ?? ["file"]);
      return setAsk(r.data.ask);
    }
    setRes(r.data);
    setWatching(r.data.parts.some((p) => p.mission?.threads.length));
    onDone?.();
  };

  return (
    <section aria-label="Give the whole job to the agent" className="mt-3 border-2 border-ink bg-paper-raised p-3 sm:p-4">
      <p className="font-mono text-[0.68rem] tracking-widest text-verified uppercase">Hands-off</p>
      <p className="mt-1 text-sm text-ink">
        Tell {agentName} what you need and what to spend. It does the rest.{" "}
        <span className="text-ink-soft">{money(budgetLeft)} {CURRENCY} available.</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          value={job}
          onChange={(e) => setJob(e.target.value)}
          maxLength={300}
          aria-label="The whole job"
          placeholder="e.g. clean my customer data for 1000 rupees"
          className="min-w-0 flex-1 border-2 border-ink bg-paper px-2 py-1.5 text-sm text-ink"
        />
        <button
          type="button"
          data-guide="agent-job"
          disabled={busy || !job.trim()}
          onClick={() => void run()}
          className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-semibold text-paper shadow-[2px_2px_0_0_var(--ink)] hover:brightness-95 disabled:opacity-50"
        >
          {busy ? "Assigned…" : `Assign to ${agentName}`}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <label data-guide="agent-file" className={`cursor-pointer border-2 px-2.5 py-1.5 font-medium ${ask && needs.includes("file") ? "border-review bg-review/10 text-ink" : "border-ink bg-paper text-ink"} hover:bg-ink hover:text-paper`}>
          {file ? `File: ${file.name} (${Math.ceil(file.text.length / 1000)} KB)` : "Upload a file (optional, up to 100 KB)"}
          <input type="file" accept=".csv,.txt,.json,.md,text/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {file && <button type="button" onClick={() => setFile(null)} className="text-ink-soft underline">remove</button>}
        <input
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          maxLength={80}
          aria-label="Send to this vendor (optional)"
          placeholder="Send to vendor (optional name)"
          className="min-w-0 flex-1 border border-line-strong bg-paper px-2 py-1.5 text-xs text-ink"
        />
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <input
          value={linksText}
          onChange={(e) => setLinksText(e.target.value)}
          aria-label="Reference links (optional)"
          placeholder="Reference link URL(s) (optional: Drive, YouTube, Figma)"
          className={`min-w-0 border px-2 py-1.5 text-xs text-ink ${ask && needs.includes("link") ? "border-2 border-review bg-review/10" : "border-line-strong bg-paper"}`}
        />
        <input
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          maxLength={2000}
          aria-label="Short brief (optional)"
          placeholder="Short brief / goals / tone (optional)"
          className={`min-w-0 border px-2 py-1.5 text-xs text-ink ${ask && needs.includes("brief") ? "border-2 border-review bg-review/10" : "border-line-strong bg-paper"}`}
        />
      </div>
      {ask && (
        <div role="status" className="mt-2 border-2 border-review bg-paper p-2.5 text-sm text-ink">
          <p>{ask}</p>
          <button type="button" onClick={() => { setNoFile(true); setAsk(""); setNeeds([]); }} className="mt-1 text-xs text-ink-soft underline">
            Continue without extra inputs
          </button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-blocked">{err}</p>}

      {busy && (
        <div role="status" className="mt-3 flex items-center gap-2 border-2 border-verified bg-[#e3f4ec] p-3 text-sm text-ink">
          <span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-verified" />
          <span>
            <strong>Assigned.</strong> {agentName} is working on it. This takes a few seconds.
          </span>
        </div>
      )}

      {res && !busy && (
        <div className="mt-3 space-y-3">
          <div role="status" className="border-2 border-verified bg-[#e3f4ec] p-3">
            <p className="font-display text-base leading-snug font-semibold text-ink">
              {res.parts.some((p) => p.outcome === "BLOCKED_BY_GUARDIAN" || p.outcome === "NO_MATCH" || p.outcome === "NOT_HIRED" || p.outcome === "PRECHECK_FAILED") ? "Needs a look" : res.parts.every((p) => p.released) ? "All done" : "Your agent is on it"}
            </p>
            <ul className="mt-2 space-y-1 text-sm text-ink">
              {logLines(res).map((l, i) => (
                <li key={i} className="flex gap-2">
                  <span aria-hidden="true" className={l.tone === "ok" ? "text-verified" : l.tone === "wait" ? "text-review" : "text-blocked"}>{l.tone === "ok" ? "✓" : l.tone === "wait" ? "…" : "✕"}</span>
                  <span>{l.text}</span>
                </li>
              ))}
            </ul>
            {res.parts.some((p) => p.waitingForVendor) && <p className="mt-2 text-xs text-ink-soft">When the vendor delivers, open Orders to read the result and pay.</p>}
          </div>

          {res.parts.some((p) => p.mission?.threads.length) && (
            <button type="button" onClick={() => setWatching(true)} className="border-2 border-ink bg-paper px-3 py-1.5 text-xs font-semibold text-ink">
              ▶ Watch what your agent did
            </button>
          )}

          <details className="border border-line-strong bg-paper p-3 text-sm">
            <summary className="cursor-pointer font-medium text-ink">How it was done: money and helpers</summary>
            <p className="mt-2 text-ink">{res.summary}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                ["Agent's budget", res.budget.agentBudget],
                ["Used on this job", res.budget.jobBudget],
                ["Each helper got", res.budget.perHelper],
                ["Kept safe", res.budget.kept],
              ].map(([k, v]) => (
                <div key={String(k)} className="border border-line-strong bg-paper-raised p-2">
                  <dt className="text-ink-soft">{k}</dt>
                  <dd className="font-mono text-sm text-ink">{money(Number(v))} {CURRENCY}</dd>
                </div>
              ))}
            </dl>
            <ol className="mt-3 space-y-2">
              {res.parts.map((p, i) => (
                <li key={i} className="border border-line-strong bg-paper-raised p-2.5">
                  <p className="font-medium text-ink">
                    {p.helper ? `${p.helper.name} (${money(p.helper.budget)} ${CURRENCY})` : agentName}: {p.task}
                  </p>
                  {p.why && <p className="mt-1 text-xs text-ink-soft">Why a helper: {p.why}</p>}
                  <p className="mt-1 text-xs text-ink">{OUTCOME[p.outcome] ?? p.outcome}</p>
                  {p.detail && <p className="mt-1 text-xs text-ink-soft">{p.detail}</p>}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
      {watching && res && (() => {
        const part = res.parts.find((p) => p.mission?.threads.length);
        return part?.mission ? createPortal(<Mission part={{ ...part, mission: part.mission }} fileName={res.file?.name} kept={res.budget.kept} onClose={() => setWatching(false)} />, document.body) : null;
      })()}
    </section>
  );
}
