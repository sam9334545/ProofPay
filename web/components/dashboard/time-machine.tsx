"use client";

import { useState, type FormEvent } from "react";
import { CURRENCY, money, type Agent } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Service, Verdict } from "@/lib/market";
import type { TimeMachineResult } from "@/lib/advanced-features";

const field =
  "mt-1 w-full border-2 border-ink bg-paper-raised px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-verified";

function VerdictCard({ title, v }: { title: string; v: Verdict }) {
  const tone = v.decision === "APPROVE" ? "border-verified text-verified" : v.decision === "REVIEW" ? "border-review text-review" : "border-blocked text-blocked";
  return (
    <div className="border-2 border-ink bg-paper p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs text-ink-soft uppercase">{title}</p>
        <span className={`border px-2 py-0.5 font-mono text-xs font-semibold ${tone}`}>{v.decision}</span>
      </div>
      <ul className="mt-3 space-y-1 text-xs">
        {v.checks.map((c) => (
          <li key={c.id} className="flex gap-2">
            <span className={c.ok ? "text-verified" : "text-blocked"} aria-hidden="true">{c.ok ? "✓" : "✗"}</span>
            <span className="text-ink">{c.label}</span>
          </li>
        ))}
      </ul>
      {v.reasons.length > 0 && <p className="mt-3 text-xs text-blocked">{v.reasons.join(" ")}</p>}
    </div>
  );
}

/** Historical policy replay: evaluates an intent against the actual reconstructed agent/spend state at a past timestamp. */
export function TimeMachinePanel({ agents, services }: { agents: Agent[]; services: Service[] }) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [amount, setAmount] = useState("1000");
  const [atIso, setAtIso] = useState(() => new Date(Date.now() - 60_000).toISOString().slice(0, 16));
  const [res, setRes] = useState<TimeMachineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const atTime = new Date(atIso).getTime();
    const r = await api<TimeMachineResult>("/api/market/time-machine", {
      body: { atTime, agentId, serviceId, amount: Number(amount) },
    });
    setBusy(false);
    if (r.ok) setRes(r.data);
    else setError(r.error);
  };

  if (agents.length === 0 || services.length === 0) {
    return <p className="border-2 border-dashed border-line-strong p-6 text-sm text-ink-soft">Create at least one agent and wait for a marketplace listing to test Time Machine replay.</p>;
  }

  return (
    <section aria-label="Time Machine" className="space-y-5">
      <div className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">Transaction Time Machine</h2>
          <span className="border border-ink px-2 py-0.5 font-mono text-[0.65rem] uppercase">SIMULATED HISTORICAL REPLAY</span>
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          Reconstructs historical capsule, revocation, and escrow spend state at a past date/time from audit records and compares it side-by-side with current policy. Never moves funds.
        </p>

        <form onSubmit={run} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-medium text-ink">
            Historical date & time
            <input type="datetime-local" className={field} value={atIso} onChange={(e) => setAtIso(e.target.value)} required />
          </label>
          <label className="block text-xs font-medium text-ink">
            Agent
            <select className={field} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({money(a.budget)} {CURRENCY})</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-ink">
            Vendor service
            <select className={field} value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.title} · {s.vendorName}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-ink">
            Amount ({CURRENCY})
            <input type="number" min={1} step="any" className={field} value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </label>
          <div className="sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy} className="border-2 border-ink bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-authority disabled:opacity-50">
              {busy ? "Replaying history…" : "Run historical replay"}
            </button>
          </div>
        </form>
        {error && <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">{error}</p>}
      </div>

      {res && (
        <div className="sketch-card sketch-card-sm bg-paper-raised p-5 space-y-4">
          <p className="font-mono text-xs text-ink-soft">
            REPLAY ONLY · As of {new Date(res.atTime).toLocaleString()} ({res.historicalState.status}, {money(res.historicalState.leftAtTime)} {CURRENCY} free) vs Now ({res.currentState.status}, {money(res.currentState.leftNow)} {CURRENCY} free)
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <VerdictCard title={`Historical (${new Date(res.atTime).toLocaleTimeString()})`} v={res.historicalVerdict} />
            <VerdictCard title="Current policy state" v={res.currentVerdict} />
          </div>
          <div className="border-2 border-line bg-paper p-3">
            <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Why it differs (or matches)</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
              {res.differences.map((d) => <li key={d}>{d}</li>)}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
