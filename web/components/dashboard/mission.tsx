"use client";

import { useEffect, useMemo, useState } from "react";
import { CURRENCY, money } from "@/lib/agents";

export type MissionData = {
  market: { sellers: number; withinBudget: number; tooExpensive: number; budget: number; unverified?: number };
  nextBest?: { vendorName: string; score: number }[];
  threads: { score?: { price: number; speed: number; record: number }; hours?: number; rating?: number; jobs?: number; vendorName: string; ask: number; price?: number; state: string; chosen: boolean; reason: string; rounds: { from: "buyer" | "vendor"; price: number }[] }[];
  why?: string;
  checks: { label: string; ok: boolean }[];
  record: { type: string; actor: string; hash: string; prevHash: string }[];
  txHash?: string;
  cleaned?: { before: number; after: number };
};
export type MissionPart = {
  task: string;
  vendor?: string;
  price?: number;
  orderId?: string;
  outcome: string;
  detail: string;
  released: boolean;
  delivered: boolean;
  waitingForVendor?: boolean;
  mission?: MissionData;
};

const STAGES = [
  { id: "search", name: "Find sellers", why: "You don't have to call around. Your agent looks at every seller and keeps the three that fit best." },
  { id: "talk", name: "Bargain", why: "Your agent bargains with all three, and can never offer more than your signed limit." },
  { id: "check", name: "Safety check", why: "Fixed rules decide whether money may move, not the AI." },
  { id: "lock", name: "Money locked", why: "The seller can see the money is there, but cannot take it until the work arrives." },
  { id: "work", name: "Work", why: "Your file goes only to the seller you are paying." },
  { id: "record", name: "Proof", why: "Each step gets a fingerprint made from the step and the one before it. Change an old step and every later fingerprint stops matching." },
] as const;

const EVENT: Record<string, string> = {
  CREATED: "Order created",
  NEGOTIATION_AGREED: "Price agreed",
  GUARDIAN_APPROVE: "Safety check passed",
  GUARDIAN_REVIEW: "Sent to you to check",
  GUARDIAN_BLOCK: "Blocked",
  FUNDED: "Money locked",
  ACCEPTED: "Seller accepted",
  SUBMITTED: "Work sent",
  DELIVERED: "Work sent",
  RELEASED: "Seller paid",
};
const label = (t: string) => EVENT[t] ?? t.toLowerCase().replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const rupees = (n: number) => `${money(n)} ${CURRENCY}`;

/** How many small reveals a stage has before the next one starts. */
function ticksFor(stage: number, m: MissionData): number {
  if (stage === 0) return 4;
  if (stage === 1) return Math.max(1, ...m.threads.map((t) => t.rounds.length)) + 2;
  if (stage === 2) return m.checks.length + 2;
  if (stage === 5) return m.record.length + 3;
  return 4;
}

/**
 * A step-by-step view of one purchase the agent just made. It replays what really happened, slowly enough to
 * follow. It needs no clicks; pause, skip and replay are there for the person recording.
 */
export function Mission({ part, fileName, kept, onClose }: { part: MissionPart & { mission: MissionData }; fileName?: string; kept: number; onClose: () => void }) {
  const m = part.mission;
  const chosen = m.threads.find((t) => t.chosen);
  const funded = part.outcome === "FUNDED_ON_CHAIN_READY";
  // Stop at the stage the purchase actually reached.
  const last = funded ? STAGES.length - 1 : part.outcome === "NO_MATCH" ? 1 : 2;
  const still = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [pos, setPos] = useState(() => (still ? { stage: last, tick: 99 } : { stage: 0, tick: 0 }));
  const [paused, setPaused] = useState(false);
  const done = pos.stage === last && pos.tick >= ticksFor(last, m);

  useEffect(() => {
    if (paused || done) return;
    const id = window.setTimeout(() => {
      setPos((p) => (p.tick >= ticksFor(p.stage, m) && p.stage < last ? { stage: p.stage + 1, tick: 0 } : { ...p, tick: p.tick + 1 }));
    }, pos.tick >= ticksFor(pos.stage, m) ? 1600 : 850);
    return () => window.clearTimeout(id);
  }, [pos, paused, done, last, m]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const stage = STAGES[pos.stage];
  const t = pos.tick;
  const saved = chosen?.price !== undefined ? Math.max(0, chosen.ask - chosen.price) : 0;
  const locked = funded && pos.stage >= 3;

  return (
    <div role="dialog" aria-modal="true" aria-label="Your agent at work" className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-paper">
      <header className="flex flex-wrap items-center gap-3 border-b-2 border-ink bg-paper-raised px-4 py-3">
        <p className="mr-auto font-display text-lg font-semibold text-ink">
          Your agent is working <span className="text-sm font-normal text-ink-soft">· {part.task}</span>
        </p>
        {!done && (
          <>
            <button type="button" onClick={() => setPaused((v) => !v)} className="border-2 border-ink px-3 py-1 text-xs font-semibold text-ink">{paused ? "Resume" : "Pause"}</button>
            <button type="button" onClick={() => setPos({ stage: last, tick: 99 })} className="border-2 border-ink px-3 py-1 text-xs font-semibold text-ink">Skip to end</button>
          </>
        )}
        {done && <button type="button" onClick={() => { setPaused(false); setPos({ stage: 0, tick: 0 }); }} className="border-2 border-ink px-3 py-1 text-xs font-semibold text-ink">Watch again</button>}
        <button type="button" onClick={onClose} className="border-2 border-ink bg-ink px-3 py-1 text-xs font-semibold text-paper">Close</button>
      </header>

      <ol className="mx-auto flex w-full max-w-5xl gap-1 px-4 pt-4" aria-label="Steps">
        {STAGES.map((s, i) => (
          <li key={s.id} className="min-w-0 flex-1">
            <button type="button" disabled={i > last} onClick={() => { setPaused(true); setPos({ stage: i, tick: 99 }); }} className="w-full text-left disabled:opacity-35">
              <span className={`block h-1.5 ${i < pos.stage || (done && i <= last) ? "bg-verified" : i === pos.stage ? "bg-ink" : "bg-line-strong"}`} />
              <span className={`mt-1 block truncate text-[0.7rem] ${i === pos.stage ? "font-semibold text-ink" : "text-ink-soft"}`}>{s.name}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-4 px-4 py-5 md:grid-cols-[1fr_15rem]">
        <section aria-live="polite" className="min-w-0">
          <h2 className="font-display text-2xl font-semibold text-ink">{stage.name}</h2>
          <p className="mt-1 max-w-xl text-sm text-ink-soft">{stage.why}</p>

          {pos.stage === 0 && (
            <div className="mt-5 space-y-3">
              <p className="text-base text-ink"><strong className="font-display text-4xl">{t >= 1 ? m.market.sellers : 0}</strong> sellers for this kind of work</p>
              {t >= 2 && <p className="text-sm text-ink">{m.market.tooExpensive} cost more than your {rupees(m.market.budget)} limit, so they are out. {m.market.withinBudget} remain.</p>}
              {t >= 3 && (
                <ul className="grid gap-3 sm:grid-cols-3">
                  {m.threads.map((th) => (
                    <li key={th.vendorName} className="border-2 border-ink bg-paper-raised p-3">
                      <p className="text-sm font-semibold text-ink">{th.vendorName}</p>
                      <p className="mt-1 text-xs text-ink-soft">Asking {rupees(th.ask)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {pos.stage === 1 && (
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {m.threads.map((th) => {
                const shown = th.rounds.slice(0, t);
                const over = t > th.rounds.length;
                return (
                  <div key={th.vendorName} className={`border-2 p-3 ${over && th.chosen ? "border-verified bg-[#e3f4ec]" : "border-ink bg-paper-raised"}`}>
                    <p className="min-h-10 text-sm font-semibold text-ink">{th.vendorName}</p>
                    <ul className="mt-2 space-y-1.5">
                      {shown.map((r, i) => (
                        <li key={i} className={`flex ${r.from === "buyer" ? "justify-end" : "justify-start"}`}>
                          <span className={`border px-2 py-1 text-xs ${r.from === "buyer" ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink"}`}>
                            <span className="opacity-70">{r.from === "buyer" ? "Your agent" : "Seller"}</span> {money(r.price)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {over && (
                      <p className="mt-2 text-xs font-medium text-ink">
                        {th.chosen ? `✓ Chosen at ${rupees(th.price ?? th.ask)}` : th.state === "AGREED" ? `Agreed ${money(th.price ?? th.ask)}, but not the best` : th.reason}
                      </p>
                    )}
                  </div>
                );
              })}
              {t > ticksFor(1, m) - 2 && m.why && <p className="text-sm text-ink sm:col-span-3">{m.why}</p>}
            </div>
          )}

          {pos.stage === 2 && (
            <ul className="mt-5 space-y-2">
              {m.checks.slice(0, t).map((c) => (
                <li key={c.label} className="flex gap-2 border border-line-strong bg-paper-raised px-3 py-2 text-sm text-ink">
                  <span aria-hidden="true" className={c.ok ? "text-verified" : "text-blocked"}>{c.ok ? "✓" : "✕"}</span>
                  <span>{c.label}</span>
                </li>
              ))}
              {t > m.checks.length && !funded && <li className="text-sm text-blocked">{part.detail}</li>}
            </ul>
          )}

          {pos.stage === 3 && (
            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-ink">
              <div className="border-2 border-ink bg-paper-raised p-4">Your money</div>
              <span aria-hidden="true" className="text-2xl">→</span>
              <div className={`border-2 p-4 ${t >= 2 ? "border-verified bg-[#e3f4ec] font-semibold" : "border-line-strong"}`}>🔒 Locked: {rupees(part.price ?? 0)}</div>
              <span aria-hidden="true" className="text-2xl text-ink-soft">→</span>
              <div className="border-2 border-dashed border-line-strong p-4 text-ink-soft">{part.vendor}, after delivery</div>
            </div>
          )}

          {pos.stage === 4 && (
            <ul className="mt-5 space-y-2 text-sm text-ink">
              {t >= 1 && <li className="border border-line-strong bg-paper-raised px-3 py-2">{fileName ? `📄 Your file ${fileName} sent to ${part.vendor}` : `Job sent to ${part.vendor}`}</li>}
              {t >= 2 && <li className="border border-line-strong bg-paper-raised px-3 py-2">{part.waitingForVendor ? `⏳ Waiting for ${part.vendor} to do the work` : "📥 The work came back"}</li>}
              {t >= 3 && part.delivered && m.cleaned && <li className="border border-line-strong bg-paper-raised px-3 py-2">{m.cleaned.before} rows in, {m.cleaned.after} clean rows out</li>}
              {t >= 3 && part.released && <li className="border-2 border-verified bg-[#e3f4ec] px-3 py-2 font-semibold">✓ Checks passed. {part.vendor} has been paid.</li>}
            </ul>
          )}

          {pos.stage === 5 && (
            <div className="mt-5 space-y-2">
              <ol className="space-y-1.5">
                {m.record.slice(0, t).map((e) => (
                  <li key={e.hash} className="flex flex-wrap items-baseline justify-between gap-2 border border-line-strong bg-paper-raised px-3 py-1.5 text-sm text-ink">
                    <span>{label(e.type)}</span>
                    <span className="font-mono text-[0.68rem] text-ink-soft">{short(e.prevHash)} → <strong className="text-ink">{short(e.hash)}</strong></span>
                  </li>
                ))}
              </ol>
              {t > m.record.length && (
                <p className="text-sm text-ink">
                  {m.txHash ? (
                    <a className="underline" href={`https://sepolia.basescan.org/tx/${m.txHash}`} target="_blank" rel="noreferrer">See this record on the Base Sepolia test network</a>
                  ) : (
                    "Saved in the app's hash-chained record. It has not been written to the blockchain yet."
                  )}
                </p>
              )}
            </div>
          )}

          {done && (
            <div className="mt-6 border-2 border-verified bg-[#e3f4ec] p-4 text-sm text-ink">
              <p className="font-display text-lg font-semibold">
                {part.released ? "Done. You did nothing but ask." : part.waitingForVendor ? "Your money is safe while the seller works." : funded ? "Waiting for you in Orders." : "Stopped before any money moved."}
              </p>
              {funded && (
                <p className="mt-1">
                  {m.market.sellers} sellers looked at, {m.threads.length} bargained with{saved > 0 ? `, ${rupees(saved)} saved` : ""}.
                </p>
              )}
            </div>
          )}
        </section>

        <aside className="h-fit border-2 border-ink bg-paper-raised p-3 text-sm">
          {[
            ["Your limit for this", rupees(m.market.budget)],
            ["Price", chosen?.price !== undefined && pos.stage >= 1 && (pos.stage > 1 || t >= ticksFor(1, m) - 2) ? rupees(chosen.price) : "…"],
            ["Locked", locked && !(part.released && (pos.stage > 4 || done)) ? rupees(part.price ?? 0) : rupees(0)],
            ["Paid to seller", part.released && (pos.stage > 4 || done) ? rupees(part.price ?? 0) : rupees(0)],
            ["Stays with you", rupees(kept)],
          ].map(([k, v]) => (
            <p key={k} className="flex justify-between gap-2 border-b border-line-strong py-1.5 last:border-0">
              <span className="text-ink-soft">{k}</span>
              <span className="font-mono text-ink">{v}</span>
            </p>
          ))}
          <p className="mt-2 text-[0.7rem] text-ink-soft">A replay of what your agent just did. Test money; [DEMO] sellers are not real businesses.</p>
        </aside>
      </div>
    </div>
  );
}
