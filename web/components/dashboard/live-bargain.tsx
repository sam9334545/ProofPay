"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Negotiation, Thread } from "@/lib/negotiate";

const shop = (n: string) => n.replace("[DEMO] ", "");
const STEP_MS = 1400;

/** What one side said. The model's wording is used when it exists; the price is always the real one. */
function line(r: Thread["rounds"][number]) {
  if (r.say) return r.say.replace(/^[^:]{1,60}:\s+/, "").replace(/\bDemoINR\b/g, "rupees").replace(/\d{4,}/g, (n) => money(Number(n)));
  if (r.from === "buyer") return `I can pay ₹${money(r.price)}.`;
  return r.note === "Accepted." || r.note === "Approved by the vendor." ? `Deal at ₹${money(r.price)}.` : `I can do ₹${money(r.price)}.`;
}

/** The three conversations side by side, one message at a time, as if happening now. */
export function LiveBargain({ neg, live, onDone, side = "buyer" }: { neg: Negotiation; live: boolean; onDone?: () => void; side?: "buyer" | "seller" }) {
  const total = Math.max(0, ...neg.threads.map((t) => t.rounds.length));
  // Both sides count from the same moment, so their screens stay together.
  const [from, setFrom] = useState<number | null>(live ? (neg.liveAt ?? null) : null);
  const [shown, setShown] = useState(live ? 0 : total);
  const done = shown >= total;
  const finished = useRef(false);
  const started = useRef(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (done) {
      if (finished.current) return;
      finished.current = true;
      onDoneRef.current?.();
      return;
    }
    started.current ||= Date.now();
    const id = window.setInterval(() => setShown(Math.min(total, Math.max(0, Math.floor((Date.now() - (from ?? started.current)) / STEP_MS)))), 200);
    return () => window.clearInterval(id);
  }, [done, from, total]);

  const replay = () => {
    started.current = Date.now();
    setFrom(Date.now());
    setShown(0);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          {!done && <span aria-hidden="true" className="breathe inline-block h-2.5 w-2.5 rounded-full bg-verified" />}
          {side === "seller" ? (done ? "Your agent's negotiation" : "Live: a buyer's agent is talking to your agent") : done ? "The negotiation with the top 3" : "Live: your agent is talking to the top 3"}
        </p>
        {done && (
          <button type="button" onClick={replay} className="border-2 border-line-strong px-3 py-1 text-xs font-medium text-ink hover:border-ink">
            ▶ Watch again
          </button>
        )}
      </div>
      <p className="mt-0.5 text-xs text-ink-soft">
        {side === "seller" ? "Your agent bargains by your rules and the AI's judgment, half each. It never goes below your lowest price." : "Three sellers were picked by a top-3 heap: price, speed and track record, with one place kept for a real seller. Sellers never see your budget."}
      </p>

      <ol className={`mt-3 grid gap-3 ${neg.threads.length > 1 ? "lg:grid-cols-3" : "max-w-xl"}`} aria-live="polite">
        {neg.threads.map((t) => {
          const rounds = t.rounds.slice(0, shown);
          const over = shown >= t.rounds.length;
          const won = done && neg.chosen?.serviceId === t.serviceId;
          return (
            <li key={t.serviceId} className={`flex flex-col border-2 bg-paper p-2.5 ${won ? "border-verified shadow-[4px_4px_0_0_var(--verified)]" : "border-ink"}`}>
              <p className="text-sm font-semibold text-ink">
                {side === "seller" ? "Buyer's agent" : shop(t.vendorName)}
                {side === "buyer" && t.live && <span className="ml-1.5 border border-verified px-1 text-[0.6rem] text-verified uppercase">Real seller</span>}
              </p>
              <p className="text-[0.7rem] text-ink-soft">Asking ₹{money(t.ask)}</p>
              {t.pitch && <p className="mt-1.5 border-l-2 border-verified pl-2 text-[0.72rem] text-ink">{side === "seller" ? "Your agent" : "Seller's agent"}: {t.pitch}{t.judged && <span className="mt-0.5 block text-[0.62rem] text-ink-soft">Decided half by the seller&apos;s rules, half by AI</span>}</p>}
              <ul className="mt-2 space-y-1.5 text-xs">
                {rounds.map((r, i) => (
                  <li key={i} className={(r.from === "buyer") === (side === "buyer") ? "flex justify-end" : "flex"}>
                    <span className={`max-w-[90%] border px-2 py-1.5 ${(r.from === "buyer") === (side === "buyer") ? "border-ink bg-ink text-paper" : "border-ink bg-paper-raised text-ink"}`}>
                      <span className="block text-[0.6rem] uppercase opacity-70">{r.from === "buyer" ? (side === "seller" ? "Buyer's agent" : neg.agentName) : side === "seller" ? "Your agent" : "Seller's agent"}</span>
                      {line(r)}
                    </span>
                  </li>
                ))}
                {!over && <li aria-hidden="true" className="breathe w-fit border border-line-strong px-2 py-1 text-ink-soft">typing…</li>}
              </ul>
              {over && (
                <p className={`mt-2 text-xs font-semibold ${won ? "text-verified" : "text-ink-soft"}`}>
                  {won && side === "seller" ? `✓ Deal at ₹${money(t.price ?? t.ask)}` : won ? `✓ Chosen at ₹${money(t.price ?? t.ask)}` : t.state === "AGREED" ? `Agreed ₹${money(t.price ?? t.ask)}, but not the best` : t.reason}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A saved negotiation behind a button, for an order or a past request. */
export function SavedBargain({ id }: { id: string }) {
  const [neg, setNeg] = useState<Negotiation | null>(null);
  const [error, setError] = useState("");
  if (neg) return <LiveBargain neg={{ ...neg, liveAt: undefined }} live />;
  return (
    <p>
      <button
        type="button"
        onClick={() => void api<Negotiation>(`/api/market/negotiations/${id}`).then((r) => (r.ok ? setNeg(r.data) : setError(r.error)))}
        className="border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper"
      >
        ▶ See the live negotiation
      </button>
      {error && <span role="alert" className="ml-2 text-sm text-blocked">{error}</span>}
    </p>
  );
}

/** Every negotiation the agents have held, newest first. The newest one starts open. */
export function Negotiations({ version }: { version: number }) {
  const [list, setList] = useState<Negotiation[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api<{ negotiations: Negotiation[] }>("/api/market/negotiations").then((r) => {
      if (!live || !r.ok) return;
      const talked = r.data.negotiations.filter((n) => n.threads.length).slice(0, 10);
      setList(talked);
      setOpen(talked[0]?.id ?? null);
    });
    return () => {
      live = false;
    };
  }, [version]);
  if (!list.length) return null;
  return (
    <section aria-label="Negotiations" className="space-y-3">
      <h2 className="font-display text-xl font-semibold text-ink">Negotiations</h2>
      <ul className="space-y-3">
        {list.map((n) => (
          <li key={n.id} className="border-2 border-ink bg-paper-raised">
            <button type="button" aria-expanded={open === n.id} onClick={() => setOpen(open === n.id ? null : n.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-ink">{n.task}</span>
                <span className="block text-xs text-ink-soft">
                  {n.agentName} · talked to {n.threads.length}
                  {n.chosen ? ` · best price ₹${money(n.chosen.price)}` : " · no deal"}
                </span>
              </span>
              <span aria-hidden="true" className="text-ink-soft">{open === n.id ? "▲" : "▼"}</span>
            </button>
            {open === n.id && (
              <div className="px-4 pb-4">
                <LiveBargain neg={n} live={false} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
