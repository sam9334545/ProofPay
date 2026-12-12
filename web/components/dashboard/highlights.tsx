"use client";

import { useEffect, useState } from "react";
import { money, type Agent } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Order, Service } from "@/lib/market";
import type { Negotiation } from "@/lib/negotiate";

const HELD = ["PENDING", "ACCEPTED", "SUBMITTED"];
const COMPARE: [string, string][] = [
  ["You call sellers one by one for days", "Your agent compares them all and bargains in seconds"],
  ["You pay an advance and hope", "Money is held and paid only after delivery"],
  ["An assistant with your card can overspend", "A hard limit is checked on every single purchase"],
  ["The seller is busy and you start again", "Your agent moves to the next seller by itself"],
  ["Proof is a chat message or a paper bill", "Every step is chained by hashes and cannot be quietly changed"],
];

type Tried = { reasons: string[]; amount: number; seller: string };

/** What using ProofPay actually gets you, in live numbers, plus a way to test its promises. */
export function Highlights({ agents, orders, onKill, onTab, onWhy }: { agents: Agent[]; orders: Order[]; onKill: () => void; onWhy: () => void; onTab: (tab: "proof" | "orders") => void }) {
  const [talks, setTalks] = useState<Negotiation[]>([]);
  const [tried, setTried] = useState<Tried | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void api<{ negotiations: Negotiation[] }>("/api/market/negotiations").then((r) => {
      if (live && r.ok) setTalks(r.data.negotiations);
    });
    return () => {
      live = false;
    };
  }, [orders.length]);

  const saved = talks.reduce((sum, n) => {
    const t = n.orderId ? n.threads.find((x) => x.serviceId === n.chosen?.serviceId) : undefined;
    return sum + (t && n.chosen ? Math.max(0, t.ask - n.chosen.price) : 0);
  }, 0);
  const stats: [string, string][] = [
    ["Money saved by bargaining", `₹${money(saved)}`],
    ["Money held safely", `₹${money(orders.filter((o) => HELD.includes(o.status)).reduce((s, o) => s + o.amount, 0))}`],
    ["Sellers bargained with", String(talks.reduce((s, n) => s + n.threads.length, 0))],
    ["Bad purchases stopped", String(orders.filter((o) => o.status === "BLOCKED").length)],
  ];

  /** A real attempt to overspend on the wrong thing. The Guardian must refuse it. */
  const cheat = async () => {
    const agent = [...agents].reverse().find((a) => a.status === "active" && a.capsule);
    if (!agent) return setNote("Ask for something first, so there is an agent to test.");
    setBusy(true);
    setNote("");
    setTried(null);
    const list = await api<{ services: Service[] }>("/api/market/services");
    const other = list.ok ? list.data.services.find((s) => s.category !== agent.category) : undefined;
    if (!other) {
      setBusy(false);
      return setNote("No other kind of seller to try right now.");
    }
    const amount = agent.budget * 3;
    const r = await api<Order>("/api/market/orders", { body: { agentId: agent.id, serviceId: other.id, amount, task: `Trick: buy ${other.title} for three times the budget` } });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    if (r.data.status !== "BLOCKED") return setNote("That purchase was allowed. Check it under Orders.");
    setTried({ amount, seller: other.vendorName, reasons: r.data.verdict.checks.filter((c) => !c.ok).map((c) => c.label) });
  };

  const action = "border-2 border-ink bg-paper px-4 py-2.5 text-sm font-semibold text-ink hover:bg-ink hover:text-paper disabled:opacity-50";
  return (
    <section aria-label="Why ProofPay" className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([k, v]) => (
          <li key={k} className="border-2 border-ink bg-paper-raised p-4">
            <p className="text-[0.7rem] text-ink-soft uppercase">{k}</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink">{v}</p>
          </li>
        ))}
      </ul>

      <div className="border-2 border-ink bg-paper-raised p-4">
        <h2 className="font-display text-xl font-semibold text-ink">Why use ProofPay</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left">
              <th scope="col" className="w-1/2 border-b-2 border-ink pb-2 text-ink-soft">The usual way</th>
              <th scope="col" className="w-1/2 border-b-2 border-ink pb-2 text-ink">With ProofPay</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map(([before, after]) => (
              <tr key={before} className="border-b border-line align-top">
                <td className="py-2 pr-3 text-ink-soft">✕ {before}</td>
                <td className="py-2 font-medium text-ink">✓ {after}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => void cheat()} className="border-2 border-blocked bg-blocked px-4 py-2.5 text-sm font-semibold text-paper disabled:opacity-50">
            {busy ? "Trying…" : "Try to cheat my agent"}
          </button>
          <button type="button" onClick={onKill} className={action}>Emergency stop</button>
          <button type="button" onClick={() => onTab("orders")} className={action}>GST receipt and share link</button>
          <button type="button" onClick={() => onTab("proof")} className={action}>Check the proof</button>
          <button type="button" onClick={onWhy} className={action}>Why we are different</button>
        </div>

        {note && <p role="status" className="mt-3 text-sm text-ink">{note}</p>}
        {tried && (
          <div role="status" className="mt-3 border-2 border-blocked bg-paper p-3">
            <p className="font-semibold text-blocked">✕ Blocked. No money moved.</p>
            <p className="mt-1 text-sm text-ink">The trick: spend ₹{money(tried.amount)} at {tried.seller}. The Guardian refused because these rules failed:</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-ink">
              {tried.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
