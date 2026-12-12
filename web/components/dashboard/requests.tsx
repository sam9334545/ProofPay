"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Mission, type MissionData, type MissionPart } from "@/components/dashboard/mission";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Order } from "@/lib/market";

export type JobRecord = {
  id: string;
  at: number;
  budget: number;
  result: { job: string; file?: { name: string }; budget: { kept: number }; parts: (MissionPart & { mission?: MissionData })[] };
};

const shop = (n: string) => n.replace("[DEMO] ", "");

function Row({ n, title, show, children }: { n: number; title: string; show: boolean; children?: React.ReactNode }) {
  if (!show) return null;
  return (
    <li className="relative border-l-2 border-ink pb-4 pl-6 last:pb-0">
      <span aria-hidden="true" className="absolute top-0 -left-[13px] grid h-6 w-6 place-items-center rounded-full border-2 border-ink bg-verified text-[0.7rem] font-semibold text-paper">{n}</span>
      <p className="text-sm font-semibold text-ink">{title}</p>
      <div className="mt-1 text-sm text-ink-soft">{children}</div>
    </li>
  );
}

function Bar({ label, got, max }: { label: string; got: number; max: number }) {
  return (
    <p className="flex items-center gap-2 text-[0.7rem]">
      <span className="w-20 shrink-0">{label}</span>
      <span className="h-1.5 flex-1 bg-line"><span className="block h-full bg-verified" style={{ width: `${Math.round((got / max) * 100)}%` }} /></span>
      <span className="w-10 shrink-0 text-right font-mono">{got}/{max}</span>
    </p>
  );
}

/** One request: every step the agent took, and why that seller was picked. A new one opens step by step. */
function Request({ record, order, fresh }: { record: JobRecord; order?: Order; fresh: boolean }) {
  const part = record.result.parts.find((p) => p.mission?.threads.length) ?? record.result.parts[0];
  const m = part?.mission;
  const [step, setStep] = useState(fresh ? 1 : 99);
  const [open, setOpen] = useState(fresh);
  const [watch, setWatch] = useState(false);

  useEffect(() => {
    if (!fresh || step > 8) return;
    const id = window.setTimeout(() => setStep((v) => v + 1), 1400);
    return () => window.clearTimeout(id);
  }, [fresh, step]);

  const chosen = m?.threads.find((t) => t.chosen);
  // The order may have moved on since the request was made, so its live status wins.
  const status = order?.status;
  const state =
    status === "RELEASED" ? { text: "Done and paid", tone: "border-verified text-verified" }
    : status === "SUBMITTED" ? { text: "Work arrived: check and pay", tone: "border-review text-ink" }
    : status === "PENDING" || status === "ACCEPTED" ? { text: "Seller is working", tone: "border-review text-ink" }
    : !part?.orderId ? { text: "Not bought", tone: "border-blocked text-blocked" }
    : { text: status ? status.toLowerCase() : "In progress", tone: "border-ink text-ink" };
  const delivered = part?.delivered || status === "SUBMITTED" || status === "RELEASED";
  const paid = part?.released || status === "RELEASED";

  return (
    <li className="border-2 border-ink bg-paper-raised">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-ink">{record.result.job}</span>
          <span className="block text-xs text-ink-soft">Up to ₹{money(record.budget)}{part?.vendor ? ` · ${shop(part.vendor)} · ₹${money(part.price ?? 0)}` : ""}</span>
        </span>
        <span className={`border-2 px-2 py-1 text-xs font-semibold ${step <= 8 && fresh ? "border-ink text-ink" : state.tone}`}>{fresh && step <= 8 ? "Processing…" : state.text}</span>
        <span aria-hidden="true" className="text-ink-soft">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <ol className="px-6 pt-1 pb-5">
          <Row n={1} title="Got your request" show={step >= 1}>
            {record.result.file ? `With your file ${record.result.file.name}.` : "No file."} Your limit is ₹{money(record.budget)}.
          </Row>
          {m && (
            <>
              <Row n={2} title={`Searched ${m.market.sellers} sellers`} show={step >= 2}>
                <ul className="space-y-0.5">
                  {!!m.market.unverified && <li>✕ {m.market.unverified} not verified yet</li>}
                  <li>✕ {m.market.tooExpensive} cost more than your limit, even after bargaining</li>
                  <li>✓ {m.market.withinBudget} can do it within ₹{money(m.market.budget)}</li>
                </ul>
              </Row>
              <Row n={3} title="Scored them and kept the best 3" show={step >= 3}>
                <p>Each seller gets marks out of 100: low price 50, fast delivery 20, track record 30.</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                  {m.threads.map((t) => (
                    <li key={t.vendorName} className="border border-line-strong bg-paper p-2">
                      <p className="text-xs font-semibold text-ink">{shop(t.vendorName)}</p>
                      <p className="mb-1 text-[0.7rem]">{t.rating ? `★ ${t.rating} (sample) · ` : ""}₹{money(t.ask)} · {t.hours}h</p>
                      {t.score && (
                        <>
                          <Bar label="Price" got={t.score.price} max={50} />
                          <Bar label="Speed" got={t.score.speed} max={20} />
                          <Bar label="Record" got={t.score.record} max={30} />
                          <p className="mt-1 text-xs font-semibold text-ink">{t.score.price + t.score.speed + t.score.record} / 100</p>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                {!!m.nextBest?.length && <p className="mt-2 text-xs">Just missed: {m.nextBest.map((s) => `${shop(s.vendorName)} (${s.score})`).join(", ")}.</p>}
              </Row>
              <Row n={4} title="Bargained with all 3" show={step >= 4}>
                <ul className="space-y-1">
                  {m.threads.map((t) => (
                    <li key={t.vendorName}>
                      <span className="text-ink">{shop(t.vendorName)}:</span> asked ₹{money(t.ask)}, {t.price !== undefined && t.state === "AGREED" ? `came down to ₹${money(t.price)} after ${t.rounds.length} messages` : t.reason.toLowerCase()}
                    </li>
                  ))}
                </ul>
              </Row>
              <Row n={5} title={chosen ? `Picked ${shop(chosen.vendorName)}` : "Picked a seller"} show={step >= 5}>
                {chosen?.price !== undefined ? (
                  <p>
                    Out of the three, it agreed the lowest price: <strong className="text-ink">₹{money(chosen.price)}</strong>, saving ₹{money(Math.max(0, chosen.ask - chosen.price))}.
                    {chosen.score ? ` It scored ${chosen.score.price + chosen.score.speed + chosen.score.record} out of 100${chosen.rating ? `, rated ★ ${chosen.rating}` : ""}, and delivers in ${chosen.hours} hours.` : ""}
                  </p>
                ) : (
                  <p>{m.why}</p>
                )}
              </Row>
              <Row n={6} title="Safety check" show={step >= 6}>
                {m.checks.length ? `${m.checks.filter((c) => c.ok).length} of ${m.checks.length} rules passed: your limit, the kind of work, the seller and more.` : part?.detail}
              </Row>
            </>
          )}
          {!m && <Row n={2} title="What happened" show={step >= 2}>{part?.detail}</Row>}
          {part?.orderId && (
            <>
              <Row n={7} title="Money held safely" show={step >= 7}>₹{money(part.price ?? 0)} is locked. The seller cannot take it until the work arrives.</Row>
              <Row n={8} title={delivered ? "Work received" : "Waiting for the work"} show={step >= 8}>
                {delivered ? (m?.cleaned ? `${m.cleaned.before} rows in, ${m.cleaned.after} clean rows out.` : "Open My orders to read it.") : `${shop(part.vendor ?? "The seller")} is working on it.`}
              </Row>
              <Row n={9} title={paid ? "Seller paid" : "Payment"} show={step >= 9}>
                {paid ? `₹${money(part.price ?? 0)} was released.` : delivered ? "Read the work, then release the money in My orders." : "Held until the work arrives."} 🔒 Saved in a record nobody can quietly change.{" "}
                {m?.txHash ? <a className="underline" href={`https://sepolia.basescan.org/tx/${m.txHash}`} target="_blank" rel="noreferrer">On the blockchain (test network).</a> : "Not on the blockchain yet."}
              </Row>
            </>
          )}
          {step > 8 && m && m.threads.length > 0 && (
            <li className="list-none pt-1">
              <button type="button" onClick={() => setWatch(true)} className="text-sm text-ink underline">▶ Watch it full screen</button>
            </li>
          )}
        </ol>
      )}
      {watch && part && m && createPortal(<Mission part={{ ...part, mission: m }} fileName={record.result.file?.name} kept={record.result.budget.kept} onClose={() => setWatch(false)} />, document.body)}
    </li>
  );
}

/** "Processing": everything the owner asked for, newest first, updating as orders move. */
export function Requests({ orders, version }: { orders: Order[]; version: number }) {
  const [jobs, setJobs] = useState<JobRecord[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void api<{ jobs: JobRecord[] }>("/api/market/jobs").then((r) => {
      if (!live) return;
      if (r.ok) setJobs(r.data.jobs);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [version]);

  if (error) return <p role="alert" className="text-sm text-blocked">{error}</p>;
  if (!jobs) return <p className="text-sm text-ink-soft">Opening your requests…</p>;
  if (!jobs.length) return <p className="border-2 border-dashed border-line-strong p-8 text-center text-sm text-ink-soft">No work requests yet. Ask under New work.</p>;
  return (
    <ul className="space-y-3">
      {jobs.map((j, i) => (
        <Request key={j.id} record={j} order={orders.find((o) => o.id === j.result.parts[0]?.orderId)} fresh={i === 0 && version > 0} />
      ))}
    </ul>
  );
}
