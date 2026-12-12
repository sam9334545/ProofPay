"use client";

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Mission, type MissionData, type MissionPart } from "@/components/dashboard/mission";
import { SellerShop } from "@/components/marketplace/seller-shop";
import type { Agent, Draft } from "@/lib/agents";
import { approveAgent } from "@/lib/approve-agent";
import { api } from "@/lib/market-client";
import { guessCategory } from "@/lib/voice-parse";

type Result = { parts: (MissionPart & { mission?: MissionData })[]; file?: { name: string }; budget: { kept: number } };

const input = "min-w-0 flex-1 border-2 border-ink bg-paper px-3 py-2.5 text-base text-ink";
const next = "border-2 border-ink bg-ink px-4 py-2.5 text-sm font-semibold text-paper disabled:opacity-40";
const choice = "border-2 border-ink bg-paper px-4 py-2.5 text-left text-sm font-medium text-ink hover:bg-ink hover:text-paper";

function Ask({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-base text-ink">
      <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper">🤖</span>
      <span className="border-2 border-ink bg-paper px-3 py-1.5">{children}</span>
    </p>
  );
}

function Said({ children, onChange }: { children: React.ReactNode; onChange?: () => void }) {
  return (
    <p className="flex items-center justify-end gap-2 text-base">
      {onChange && <button type="button" onClick={onChange} className="text-xs text-ink-soft underline">change</button>}
      <span className="border-2 border-ink bg-ink px-3 py-1.5 text-paper">{children}</span>
    </p>
  );
}

/**
 * Buying, as a short conversation: what, how much, a file, and whether to pay on its own or check first.
 * One question at a time, in plain words.
 */
export function BuyerHome({ address, onRefresh }: { address: string; onRefresh: () => void }) {
  const [step, setStep] = useState(0);
  const [draftText, setDraftText] = useState("");
  const [what, setWhat] = useState("");
  const [budget, setBudget] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [review, setReview] = useState<boolean | null>(null);
  const [seller, setSeller] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [watching, setWatching] = useState(false);

  const say = (e: FormEvent) => {
    e.preventDefault();
    const v = draftText.trim();
    if (!v) return;
    if (step === 0) {
      setWhat(v.slice(0, 200));
      setDraftText("");
      setStep(1);
      return;
    }
    const n = Number(v.replace(/[^\d]/g, ""));
    if (!(n > 0)) return setMsg("Write the amount in numbers, like 2000.");
    setBudget(String(n));
    setDraftText("");
    setMsg("");
    setStep(2);
  };

  const pick = async (f: File | undefined) => {
    setMsg("");
    if (!f) return;
    if (f.size > 100_000) return setMsg("That file is too big (100 KB at most).");
    const text = await f.text();
    if (text.includes("\u0000")) return setMsg("Only text files like CSV or TXT can be sent.");
    setFile({ name: f.name, text });
    setStep(3);
  };

  const back = (to: number) => {
    setStep(to);
    setRes(null);
    setMsg("");
  };

  const go = async () => {
    setMsg("");
    setRes(null);
    setBusy("Getting your agent ready…");
    const draft: Draft = { task: what, category: guessCategory(what) ?? "DATA_PROCESSING", budget: Number(budget), parentId: null, ttlHours: 24, mode: "autonomous" };
    const made = await api<Agent>("/api/market/agents", { body: { draft, via: "manual" } });
    if (!made.ok) return (setBusy(""), setMsg(made.error));
    const ok = await approveAgent(made.data, address);
    if (!ok.ok) return (setBusy(""), setMsg(ok.error));
    setBusy("Looking through sellers and bargaining…");
    // Demo mode only: fills the market with [DEMO] sellers. Elsewhere it is refused and ignored.
    await api("/api/market/demo/scenario", { body: { step: "market" } });
    const r = await api<Result | { needsFile: true; ask: string }>(`/api/market/agents/${made.data.id}/job`, {
      body: { job: what, single: true, review: review === true, ...(file ? { file } : { noFile: true }), ...(seller ? { vendor: seller } : {}) },
    });
    setBusy("");
    onRefresh();
    if (!r.ok) return setMsg(r.error);
    if ("needsFile" in r.data) return setMsg("Please add your file first.");
    setRes(r.data);
    setWatching(r.data.parts.some((p) => p.mission?.threads.length));
  };

  const again = () => {
    setStep(0);
    setWhat("");
    setBudget("");
    setFile(null);
    setReview(null);
    setSeller("");
    setRes(null);
    setMsg("");
  };

  const part = res?.parts.find((p) => p.mission?.threads.length);
  const first = res?.parts[0];
  const tx = part?.mission?.txHash;

  return (
    <div className="space-y-6">
      <section aria-label="Get work done" className="space-y-3 border-2 border-ink bg-paper-raised p-4 shadow-[4px_4px_0_0_var(--ink)] sm:p-6">
        <Ask>What work do you need?</Ask>
        {step > 0 && <Said onChange={() => back(0)}>{what}</Said>}
        {step >= 1 && <Ask>What is the most you can pay? (₹)</Ask>}
        {step > 1 && <Said onChange={() => back(1)}>₹{budget}</Said>}
        {step >= 2 && <Ask>Do you have a file for this work?</Ask>}
        {step > 2 && <Said onChange={() => back(2)}>{file ? `📄 ${file.name}` : "No file"}</Said>}
        {step >= 3 && <Ask>Should I pay the seller by myself, or show you the work first?</Ask>}
        {step > 3 && <Said onChange={() => back(3)}>{review ? "Show me first" : "Do it all for me"}</Said>}

        {step < 2 && (
          <form onSubmit={say} className="flex gap-2 pt-1">
            <input key={step} autoFocus className={input} value={draftText} onChange={(e) => setDraftText(e.target.value)} inputMode={step === 1 ? "numeric" : "text"} aria-label={step === 0 ? "What work do you need" : "Most you can pay"} placeholder={step === 0 ? "Clean my customer list" : "2000"} />
            <button type="submit" disabled={!draftText.trim()} className={next}>Send</button>
          </form>
        )}
        {step === 2 && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <label className={`${choice} cursor-pointer`}>
              📎 Add my file
              <input type="file" accept=".csv,.txt,.json,text/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <button type="button" className={choice} onClick={() => { setFile(null); setStep(3); }}>No file needed</button>
          </div>
        )}
        {step === 3 && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <button type="button" className={choice} onClick={() => { setReview(false); setStep(4); }}>⚡ Do it all for me<span className="block text-xs font-normal opacity-80">Buy and pay when the work passes the checks.</span></button>
            <button type="button" className={choice} onClick={() => { setReview(true); setStep(4); }}>👀 Show me first<span className="block text-xs font-normal opacity-80">I look at the work before money goes.</span></button>
          </div>
        )}
        {step === 4 && !res && (
          <div className="pt-1">
            <button type="button" disabled={!!busy} onClick={() => void go()} className="w-full border-2 border-ink bg-verified px-5 py-3.5 text-base font-semibold text-paper shadow-[2px_2px_0_0_var(--ink)] disabled:opacity-60">
              {busy || `Yes, start. Spend up to ₹${budget}`}
            </button>
            {seller && <p className="mt-2 text-sm text-ink">Seller: <strong>{seller.replace("[DEMO] ", "")}</strong> <button type="button" onClick={() => setSeller("")} className="underline">let the agent choose</button></p>}
          </div>
        )}
        {msg && <p role="alert" className="text-sm text-blocked">{msg}</p>}

        {first && (
          <div role="status" className="space-y-1 border-2 border-verified bg-[#e3f4ec] p-4 text-sm text-ink">
            <p className="text-base font-semibold">
              {first.released
                ? `✓ Done. ${first.vendor} was paid ₹${first.price}.`
                : first.delivered
                  ? `📥 The work is here. Read it in My orders, then release ₹${first.price}.`
                  : first.waitingForVendor
                    ? `⏳ ${first.vendor} has your work. Your ₹${first.price} is held safely.`
                    : first.detail || "Please check My orders below."}
            </p>
            {first.orderId && (
              <p>🔒 Saved in a record nobody can quietly change. {tx ? <a className="underline" href={`https://sepolia.basescan.org/tx/${tx}`} target="_blank" rel="noreferrer">It is on the blockchain (test network).</a> : "Not written to the blockchain yet."}</p>
            )}
            <div className="flex gap-4 pt-1">
              {part && <button type="button" onClick={() => setWatching(true)} className="underline">▶ See how it was done</button>}
              <button type="button" onClick={again} className="underline">New work</button>
            </div>
          </div>
        )}
      </section>

      <SellerShop onPick={setSeller} picked={seller} />

      {watching && part?.mission && createPortal(<Mission part={{ ...part, mission: part.mission }} fileName={res?.file?.name} kept={res?.budget.kept ?? 0} onClose={() => setWatching(false)} />, document.body)}
    </div>
  );
}
