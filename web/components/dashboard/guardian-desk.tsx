"use client";

import { useEffect, useRef, useState } from "react";
import { LiveBargain } from "@/components/dashboard/live-bargain";
import type { Agent, Draft } from "@/lib/agents";
import { approveAgent } from "@/lib/approve-agent";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Negotiation } from "@/lib/negotiate";
import { parseWanted, type Wanted } from "@/lib/procure";

type Thread = { vendorName: string; ask: number; price?: number; agreed: boolean; chosen: boolean; reason: string; rounds: { from: "buyer" | "vendor"; price: number }[]; rating?: number; hours?: number; score: number };
type Plan = { talk: Negotiation; negotiationId: string | null; why: string; market: { sellers: number; rightModel: number; inBudget: number; budget: number }; threads: Thread[] };
type Mode = "auto" | "ask";
type Phase = "idle" | "asking" | "ready" | "working" | "planned" | "placing";

const shop = (n: string) => n.replace("[DEMO] ", "");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Steps of the live graph, in order. */
const NODES = ["Your agent", "Searching the market", "Best 3 sellers", "Bargaining", "Your choice"] as const;

const missing = (w: Wanted): keyof Wanted | null => (!w.quantity ? "quantity" : !w.ram ? "ram" : !w.budget ? "budget" : null);
const QUESTION: Record<string, string> = {
  quantity: "How many laptops do you need?",
  ram: "How much memory should each one have: 8, 16 or 32 GB?",
  budget: "What is the total budget for all of them?",
};

/** The conversation and the work behind "I need 100 laptops". Nothing is ordered until the owner says so. */
export function useProcure(address: string | null, onRefresh: () => void, onOrdered: () => void) {
  const [want, setWant] = useState<Wanted>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>("ask");
  /** True once every message of the negotiation has been shown. */
  const [talked, setTalked] = useState(false);
  // Cancel moves this on, so anything still running for the old request stops.
  const run = useRef(0);
  const ordering = useRef(false);
  // The voice box calls `say` from an older render, so it reads the latest values from here.
  const now = useRef({ want, phase, agent, plan });
  useEffect(() => {
    now.current = { want, phase, agent, plan };
  }, [want, phase, agent, plan]);

  const start = async (chosen: Mode): Promise<string> => {
    const w = now.current.want;
    if (!address || !w.quantity || !w.ram || !w.budget) return "Tell me the quantity, memory and budget first.";
    const mine = ++run.current;
    setMode(chosen);
    setTalked(false);
    setError("");
    setPhase("working");
    setStep(0);
    setPlan(null);
    const draft: Draft = { task: `${w.quantity} laptops, ${w.ram} GB`, category: "ELECTRONICS", budget: w.budget, parentId: null, ttlHours: 24, mode: "autonomous" };
    const made = await api<Agent>("/api/market/agents", { body: { draft, via: "voice" } });
    const fail = (m: string) => {
      setError(m);
      setPhase("ready");
      return m;
    };
    if (!made.ok) return fail(made.error);
    const ok = await approveAgent(made.data, address);
    if (!ok.ok) return fail(ok.error);
    setAgent(made.data);
    onRefresh();
    const r = await api<Plan>("/api/market/procure", { body: { step: "plan", agentId: made.data.id, quantity: w.quantity, ram: w.ram } });
    if (!r.ok) return fail(r.error);
    // Friendlier wording for the messages. The prices stay exactly as agreed.
    const worded = await api<Negotiation>(`/api/market/negotiations/${r.data.talk.id}`, { body: { action: "narrate" } });
    if (mine !== run.current) return "Cancelled.";
    setPlan({ ...r.data, talk: worded.ok ? worded.data : r.data.talk });
    // Reveal the real results one box at a time, then let the negotiation play.
    void (async () => {
      for (let i = 1; i <= 3; i++) {
        await wait(1500);
        if (mine !== run.current) return;
        setStep(i);
      }
    })();
    return `${made.data.name} is ready with your budget of ${money(w.budget)} rupees. I am looking into the market now.`;
  };

  /** Every message has been read. In autonomous mode the order goes out now. */
  const afterTalk = async () => {
    const mine = run.current;
    setTalked(true);
    setStep(NODES.length);
    setPhase("planned");
    if (mode !== "auto" || !now.current.plan?.negotiationId) return;
    await wait(4000);
    if (mine === run.current) await place();
  };

  const place = async (): Promise<string> => {
    const { agent: a, plan: p } = now.current;
    if (!a || !p?.negotiationId) return "There is no agreed offer to order yet.";
    if (ordering.current) return "I am already placing it.";
    ordering.current = true;
    setError("");
    setPhase("placing");
    const r = await api<{ orderId: string }>("/api/market/procure", { body: { step: "place", agentId: a.id, negotiationId: p.negotiationId, auto: mode === "auto" } });
    ordering.current = false;
    if (!r.ok) {
      setError(r.error);
      setPhase("planned");
      return r.error;
    }
    reset();
    onRefresh();
    onOrdered();
    return "Your order is placed and the money is held safely. You pay the seller after the laptops arrive.";
  };

  const reset = () => {
    run.current++;
    setTalked(false);
    setWant({});
    setPhase("idle");
    setStep(0);
    setAgent(null);
    setPlan(null);
    setError("");
  };

  /** One thing the owner said. Returns the reply, or null when it has nothing to do with buying goods. */
  const say = async (text: string): Promise<string | null> => {
    const { want: w, phase: at } = now.current;
    const yes = /^\s*(yes|ok(ay)?|go|go ahead|start|place( the)? order|confirm|haan|हाँ|हां)\b/i.test(text);
    const auto = /autonomous|automatic|do (it|everything) (all )?(yourself|for me)|अपने आप/i.test(text);
    if (at === "ready" && (yes || auto || /ask me|show me first/i.test(text))) return start(auto ? "auto" : "ask");
    if (at === "planned" && yes) return place();
    if (at !== "idle" && /^\s*(no|cancel|stop|नहीं)\b/i.test(text)) {
      reset();
      return "Okay, cancelled. Nothing was ordered.";
    }
    const heard = parseWanted(text, at === "asking" ? (missing(w) ?? undefined) : undefined);
    if (at === "idle" && !heard.item) return null;
    if (at === "working" || at === "placing") return "One moment, I am still working on it.";
    const merged = { ...w, ...heard };
    setWant(merged);
    now.current.want = merged;
    setError("");
    const need = missing(merged);
    if (need) {
      setPhase("asking");
      return QUESTION[need];
    }
    setPlan(null);
    setPhase("ready");
    return `Yes, I can check that: ${merged.quantity} laptops with ${merged.ram} GB, within ${money(merged.budget!)} rupees. Should I do it all myself, autonomous, or ask you before ordering?`;
  };

  return { want, phase, step, agent, plan, error, mode, talked, say, start, place, reset, afterTalk };
}

/** A box in the live graph, and what it found. */
function Node({ title, state, children }: { title: string; state: "done" | "now" | "later"; children?: React.ReactNode }) {
  return (
    <div className={`w-full min-w-0 border-2 p-3 transition-all duration-700 lg:flex-1 ${state === "now" ? "breathe border-verified bg-[#e3f4ec]" : state === "done" ? "border-ink bg-paper-raised" : "border-dashed border-line-strong bg-paper opacity-50"}`}>
      <p className="text-sm font-semibold text-ink">{state === "done" ? "✓ " : ""}{title}</p>
      <div className="mt-1 text-xs text-ink-soft">{state === "later" ? "waiting" : children}</div>
    </div>
  );
}

export function GuardianDesk({ procure }: { procure: ReturnType<typeof useProcure> }) {
  const { want, phase, step, agent, plan, error, mode, talked } = procure;
  if (phase === "idle") return null;
  const chosen = plan?.threads.find((t) => t.chosen);
  const at = (i: number) => (step > i ? "done" : step === i ? "now" : "later");
  const details: [string, string][] = [
    ["What", "Business laptops"],
    ["How many", want.quantity ? String(want.quantity) : "…"],
    ["Memory", want.ram ? `${want.ram} GB` : "…"],
    ["Total budget", want.budget ? `₹${money(want.budget)}` : "…"],
    ["Per laptop", want.budget && want.quantity ? `up to ₹${money(Math.floor(want.budget / want.quantity))}` : "…"],
    ["Agent", agent ? agent.name : "not started"],
  ];

  return (
    <section aria-label="Your request" aria-live="polite" className="space-y-4">
      <div className="border-2 border-ink bg-paper-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-ink">Your request</h2>
          <button type="button" onClick={procure.reset} className="text-xs text-ink-soft underline">Cancel</button>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {details.map(([k, v]) => (
            <div key={k} className="border border-line-strong bg-paper p-2">
              <dt className="text-[0.68rem] text-ink-soft uppercase">{k}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {phase === "asking" && <p className="mt-3 text-sm text-ink">{QUESTION[missing(want)!]} Say it or type it above.</p>}
        {phase === "ready" && (
          <div data-guide="choose-mode" className="mt-4">
            <p className="text-sm font-semibold text-ink">Assign ₹{money(want.budget!)} to an agent. How should it work?</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => void procure.start("auto")} className="breathe border-2 border-ink bg-verified p-3 text-left text-paper">
                <span className="block text-base font-semibold">Autonomous</span>
                <span className="block text-xs">It negotiates and places the order by itself, inside your budget.</span>
              </button>
              <button type="button" onClick={() => void procure.start("ask")} className="border-2 border-ink bg-paper p-3 text-left text-ink hover:bg-paper-raised">
                <span className="block text-base font-semibold">Ask me first</span>
                <span className="block text-xs">It negotiates, then you press Place the order.</span>
              </button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
      </div>

      {(phase === "working" || phase === "planned" || phase === "placing") && (
        <div className="flex flex-col items-stretch gap-2 lg:flex-row lg:items-start">
          <Node title={agent?.name ?? "Your agent"} state={at(0)}>Budget ₹{money(want.budget ?? 0)} assigned. It cannot spend more.</Node>
          <span aria-hidden="true" className="flow self-center" />
          <Node title={NODES[1]} state={at(1)}>
            {plan && (step > 1 ? `${plan.market.sellers} sellers. ${plan.market.rightModel} sell ${want.ram} GB. ${plan.market.inBudget} fit your budget.` : "Looking…")}
          </Node>
          <span aria-hidden="true" className="flow self-center" />
          <Node title={NODES[2]} state={at(2)}>
            <ul className="space-y-1">
              {plan?.threads.map((t) => <li key={t.vendorName}><span className="font-medium text-ink">{shop(t.vendorName)}</span> · ★ {t.rating} · {t.score}/100</li>)}
            </ul>
          </Node>
          <span aria-hidden="true" className="flow self-center" />
          <Node title={NODES[3]} state={at(3)}>
            <ul className="space-y-1">
              {plan?.threads.map((t) => <li key={t.vendorName}>{shop(t.vendorName)}: ₹{money(t.ask)} → {t.agreed ? <strong className="text-ink">₹{money(t.price ?? t.ask)}</strong> : "no deal"}</li>)}
            </ul>
          </Node>
          <span aria-hidden="true" className="flow self-center" />
          <Node title={chosen ? shop(chosen.vendorName) : "No deal"} state={at(4)}>
            {chosen ? `Lowest agreed price: ₹${money(chosen.price ?? chosen.ask)}, delivers in ${Math.round((chosen.hours ?? 0) / 24)} days.` : plan?.why}
          </Node>
        </div>
      )}

      {plan && step >= 3 && plan.talk.threads.length > 0 && (
        <div className="border-2 border-ink bg-paper-raised p-4">
          <LiveBargain key={plan.talk.id} neg={plan.talk} live onDone={() => void procure.afterTalk()} />
        </div>
      )}

      {talked && chosen && (phase === "planned" || phase === "placing") && (
        <div className="border-2 border-verified bg-[#e3f4ec] p-4">
          <p className="text-base font-semibold text-ink">
            {shop(chosen.vendorName)}: {want.quantity} laptops for ₹{money(chosen.price ?? chosen.ask)}
          </p>
          <p className="mt-1 text-sm text-ink">
            You save ₹{money(Math.max(0, chosen.ask - (chosen.price ?? chosen.ask)))} against the asking price. Your money is only held until the laptops arrive. Demo money only.
          </p>
          {mode === "auto" && phase === "planned" && !error && <p className="mt-2 text-sm font-semibold text-ink">Autonomous mode: placing this order in a few seconds. Press Cancel above to stop it.</p>}
          <button type="button" data-guide="place-order" disabled={phase === "placing"} onClick={() => void procure.place()} className="breathe mt-3 w-full border-2 border-ink bg-ink px-4 py-3 text-base font-semibold text-paper disabled:opacity-60">
            {phase === "placing" ? "Placing your order…" : "Place the order"}
          </button>
        </div>
      )}
    </section>
  );
}
