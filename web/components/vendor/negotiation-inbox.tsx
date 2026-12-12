"use client";

import { useCallback, useEffect, useState } from "react";
import { amountText, api, timeLeft } from "@/lib/market-client";
import { LiveBargain } from "@/components/dashboard/live-bargain";
import type { Negotiation, Thread } from "@/lib/negotiate";

type Item = { id: string; status: string; expiresAt: number; task: string; liveAt?: number; thread?: Thread };

/** Offers a buyer's agent made that this vendor's own agent held back for a human decision. */
export function NegotiationInbox() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState("");
  const [talks, setTalks] = useState<Item[]>([]);
  const [show, setShow] = useState(false);
  /** A talk that is happening right now, played in step with the buyer's screen. */
  const [current, setCurrent] = useState<Item | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const r = await api<{ negotiations: Item[] }>("/api/market/negotiations");
    if (r.ok) {
      setItems(r.data.negotiations.filter((n) => n.thread?.state === "ESCALATED" && n.status === "ESCALATED"));
      setTalks(r.data.negotiations.filter((n) => n.thread?.rounds.length).slice(0, 8));
      const fresh = r.data.negotiations.find((n) => n.thread?.rounds.length && n.liveAt && Date.now() - n.liveAt < 60_000);
      if (fresh) setCurrent((c) => (c?.id === fresh.id ? c : fresh));
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = window.setInterval(load, 2000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);

  const decide = async (id: string, action: "approve" | "decline") => {
    setBusy(id);
    await api(`/api/market/negotiations/${id}`, { body: { action } });
    setBusy("");
    load();
  };

  const watching = current?.thread && (
    <section aria-label="Live negotiation" className="border-2 border-verified bg-paper-raised p-4">
      <p className="mb-2 text-sm text-ink">Buyer wants: <strong>{current.task}</strong></p>
      <LiveBargain
        key={current.id}
        side="seller"
        live
        neg={{ agentName: "Buyer's agent", liveAt: current.liveAt, threads: [current.thread], chosen: current.thread.state === "AGREED" ? { serviceId: current.thread.serviceId } : undefined } as unknown as Negotiation}
      />
    </section>
  );

  const history = talks.length > 0 && (
    <section aria-label="Your selling agent's talks" className="border-2 border-ink bg-paper-raised p-4">
      <button type="button" aria-expanded={show} onClick={() => setShow((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
        <span className="font-display text-lg font-semibold text-ink">Your selling agent talked to {talks.length} buyer agent{talks.length > 1 ? "s" : ""}</span>
        <span aria-hidden="true" className="text-ink-soft">{show ? "▲" : "▼"}</span>
      </button>
      {show && (
        <ul className="mt-3 grid gap-3 lg:grid-cols-2">
          {talks.map((n) => (
            <li key={n.id} className="border border-line-strong bg-paper p-3">
              <p className="text-sm font-semibold text-ink">{n.task}</p>
              {n.thread!.pitch && <p className="mt-1 text-xs text-ink-soft">Your agent said: {n.thread!.pitch}</p>}
              <ul className="mt-2 space-y-1 text-xs">
                {n.thread!.rounds.map((r, i) => (
                  <li key={i} className={r.from === "vendor" ? "flex justify-end" : "flex"}>
                    <span className={`border border-ink px-2 py-1 ${r.from === "vendor" ? "bg-ink text-paper" : "bg-paper-raised text-ink"}`}>
                      {r.from === "vendor" ? "Your agent" : "Buyer's agent"}: {r.note === "Accepted." ? "deal at " : ""}{amountText(r.price)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs font-semibold text-ink">{n.thread!.state === "AGREED" ? `Agreed at ${amountText(n.thread!.price ?? 0)}` : n.thread!.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
  if (items.length === 0)
    return (
      <>
        {watching}
        {history}
      </>
    );
  return (
    <>
    {watching}
    <section aria-label="Offers waiting for you" className="border-2 border-review bg-paper-raised p-4">
      <h2 className="font-display text-lg font-semibold text-ink">Offers waiting for your approval</h2>
      <ul className="mt-3 space-y-3">
        {items.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
            <div className="text-sm text-ink">
              <strong>{amountText(n.thread!.price ?? 0)}</strong> for “{n.thread!.title}” (you asked {amountText(n.thread!.ask)}).
              <span className="ml-2 text-ink-soft">Buyer&apos;s task: {n.task} · {timeLeft(n.expiresAt - now)} left</span>
              {n.thread!.answers?.filter((a) => a.a).map((a) => (
                <span key={a.q} className="mt-1 block text-ink-soft">
                  {a.q} <strong className="text-ink">{a.a}</strong>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy === n.id} onClick={() => decide(n.id, "approve")} className="border-2 border-ink bg-verified px-4 py-2 text-sm font-medium text-paper disabled:opacity-50">
                Approve
              </button>
              <button type="button" disabled={busy === n.id} onClick={() => decide(n.id, "decline")} className="border-2 border-ink px-4 py-2 text-sm font-medium text-ink hover:bg-paper disabled:opacity-50">
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
    {history}
    </>
  );
}
