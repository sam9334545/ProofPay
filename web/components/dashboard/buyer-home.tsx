"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mission, type MissionData, type MissionPart } from "@/components/dashboard/mission";
import { SellerShop } from "@/components/marketplace/seller-shop";
import type { Agent, Draft } from "@/lib/agents";
import { api } from "@/lib/market-client";
import { guessCategory } from "@/lib/voice-parse";

type Result = { parts: (MissionPart & { mission?: MissionData })[]; file?: { name: string }; budget: { kept: number } };

const field = "mt-1 w-full border-2 border-ink bg-paper px-3 py-2.5 text-base text-ink";

/**
 * The whole buying side in plain words: say what you need, how much you can pay, add a file, press one button.
 * The only other thing asked is one approval of that amount.
 */
export function BuyerHome({ agents, onSign, onRefresh }: { agents: Agent[]; onSign: (a: Agent) => void; onRefresh: () => void }) {
  const [what, setWhat] = useState("");
  const [budget, setBudget] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [seller, setSeller] = useState("");
  const [agentId, setAgentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [watching, setWatching] = useState(false);
  const started = useRef("");

  const agent = agents.find((a) => a.id === agentId);
  const waitingForApproval = !!agent && !agent.capsule && !res;

  const run = async (id: string) => {
    setBusy(true);
    setMsg("");
    // Demo mode only: fills the market with [DEMO] sellers. Elsewhere it is refused and ignored.
    await api("/api/market/demo/scenario", { body: { step: "market" } });
    const r = await api<Result | { needsFile: true; ask: string }>(`/api/market/agents/${id}/job`, {
      body: { job: what, single: true, ...(file ? { file } : {}), ...(seller ? { vendor: seller } : {}) },
    });
    setBusy(false);
    if (!r.ok) return setMsg(r.error);
    if ("needsFile" in r.data) return setMsg("Please add your file below, then press the button again.");
    setRes(r.data);
    setWatching(r.data.parts.some((p) => p.mission?.threads.length));
    onRefresh();
  };

  // As soon as the amount is approved, the work starts by itself.
  useEffect(() => {
    if (agent?.capsule && started.current !== agent.id) {
      started.current = agent.id;
      const id = window.setTimeout(() => void run(agent.id), 0);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per approved agent
  }, [agent?.id, agent?.capsule]);

  const start = async () => {
    setMsg("");
    const amount = Number(budget);
    if (!what.trim() || !(amount > 0)) return setMsg("Write what you need and how much you can pay.");
    // Same job still waiting (for example for a file): carry on with it.
    if (agent?.capsule && !res && agent.budget === amount) return void run(agent.id);
    setRes(null);
    setBusy(true);
    const draft: Draft = { task: what.trim().slice(0, 200), category: guessCategory(what) ?? "DATA_PROCESSING", budget: amount, parentId: null, ttlHours: 24, mode: "autonomous" };
    const r = await api<Agent>("/api/market/agents", { body: { draft, via: "manual" } });
    setBusy(false);
    if (!r.ok) return setMsg(r.error);
    started.current = "";
    setAgentId(r.data.id);
    onRefresh();
    onSign(r.data);
  };

  const pick = async (f: File | undefined) => {
    setMsg("");
    if (!f) return;
    if (f.size > 100_000) return setMsg("That file is too big (100 KB at most).");
    const text = await f.text();
    if (text.includes("\u0000")) return setMsg("Only text files like CSV or TXT can be sent.");
    setFile({ name: f.name, text });
  };

  const part = res?.parts.find((p) => p.mission?.threads.length);
  const first = res?.parts[0];

  return (
    <div className="space-y-6">
      <section aria-label="Get work done" className="border-2 border-ink bg-paper-raised p-4 shadow-[4px_4px_0_0_var(--ink)] sm:p-6">
        <h2 className="font-display text-2xl font-semibold text-ink">What work do you need?</h2>
        <p className="mt-1 text-sm text-ink-soft">We find a good seller, bargain for you, and keep your money safe until the work arrives.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_11rem]">
          <label className="text-sm font-medium text-ink">
            Your work
            <input className={field} value={what} onChange={(e) => setWhat(e.target.value)} maxLength={200} placeholder="Clean my customer list" />
          </label>
          <label className="text-sm font-medium text-ink">
            Most you can pay (₹)
            <input className={field} value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="2000" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="cursor-pointer border-2 border-ink bg-paper px-3 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
            {file ? `📄 ${file.name}` : "📎 Add your file"}
            <input type="file" accept=".csv,.txt,.json,text/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
          </label>
          {seller && <span className="text-sm text-ink">Seller: <strong>{seller.replace("[DEMO] ", "")}</strong> <button type="button" onClick={() => setSeller("")} className="underline">change</button></span>}
          <button type="button" disabled={busy} onClick={() => void start()} className="ml-auto border-2 border-ink bg-verified px-5 py-2.5 text-base font-semibold text-paper shadow-[2px_2px_0_0_var(--ink)] disabled:opacity-50">
            {busy ? "Working…" : "Find me a seller"}
          </button>
        </div>
        {msg && <p role="alert" className="mt-3 text-sm text-blocked">{msg}</p>}
        {waitingForApproval && (
          <p role="status" className="mt-3 text-sm text-ink">
            One approval is needed for this amount. <button type="button" onClick={() => agent && onSign(agent)} className="font-semibold underline">Approve ₹{agent?.budget}</button>
          </p>
        )}
        {first && !busy && (
          <div role="status" className="mt-4 border-2 border-verified bg-[#e3f4ec] p-3 text-sm text-ink">
            <p className="font-semibold">
              {first.released ? `Your work is done. ${first.vendor} was paid ₹${first.price}.` : first.waitingForVendor ? `${first.vendor} has your work. Your ₹${first.price} is held safely.` : first.detail || "Please check My orders below."}
            </p>
            {part && <button type="button" onClick={() => setWatching(true)} className="mt-1 underline">▶ See how it was done</button>}
          </div>
        )}
      </section>

      <SellerShop onPick={setSeller} picked={seller} />

      {watching && part?.mission && createPortal(<Mission part={{ ...part, mission: part.mission }} fileName={res?.file?.name} kept={res?.budget.kept ?? 0} onClose={() => setWatching(false)} />, document.body)}
    </div>
  );
}
