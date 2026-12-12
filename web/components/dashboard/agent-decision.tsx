"use client";

import { CURRENCY, money } from "@/lib/agents";
import type { Order } from "@/lib/market";

export type ShopResult = {
  agent: string;
  order: Order | null;
  decision?: { reason: string; source: "openai" | "rules"; job: string; considered: { title: string; vendor: string; price: number; hours: number; track: string; match: number }[] };
  message?: string;
};

/** What the agent decided on its own, in its own words, and what the Guardian said about it. */
export function AgentDecision({ result, onClose, onOrders }: { result: ShopResult; onClose: () => void; onOrders: () => void }) {
  const { order, decision, message } = result;
  const verdict = order?.verdict.decision;
  return (
    <section aria-label="What the agent decided" className="sketch-card sketch-card-sm bg-paper-raised p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="font-mono text-[0.7rem] tracking-widest text-verified uppercase">{result.agent} decided</p>
        <button type="button" onClick={onClose} aria-label="Close" className="border-2 border-ink px-2 text-sm leading-6 text-ink hover:bg-ink hover:text-paper">
          ×
        </button>
      </div>
      {!order || !decision ? (
        <p className="mt-2 text-sm text-ink">{message ?? "Nothing to buy right now."}</p>
      ) : (
        <>
          <p className="mt-2 font-display text-lg leading-snug font-semibold text-ink">&ldquo;{decision.reason}&rdquo;</p>
          <p className="mt-2 text-sm text-ink-soft">
            The job: <strong className="text-ink">{decision.job}</strong>. It compared {decision.considered.length} listing{decision.considered.length === 1 ? "" : "s"} on how well they fit, price, speed and past results:
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[30rem] border-2 border-ink text-left text-xs">
              <thead className="bg-paper font-mono text-[0.68rem] text-ink-soft uppercase">
                <tr>
                  <th className="px-2 py-1.5">Listing</th>
                  <th className="px-2 py-1.5">Price</th>
                  <th className="px-2 py-1.5">Speed</th>
                  <th className="px-2 py-1.5">Track record</th>
                  <th className="px-2 py-1.5">Fit</th>
                </tr>
              </thead>
              <tbody>
                {decision.considered.map((c) => {
                  const chosen = c.title === order.task && c.price === order.amount;
                  return (
                    <tr key={`${c.title}${c.vendor}`} className={chosen ? "bg-verified/15 font-semibold text-ink" : "text-ink-soft"}>
                      <td className="px-2 py-1.5">
                        {chosen ? "✓ " : ""}
                        {c.title}
                        <span className="block font-normal">{c.vendor}</span>
                      </td>
                      <td className="px-2 py-1.5">{money(c.price)}</td>
                      <td className="px-2 py-1.5">{c.hours}h</td>
                      <td className="px-2 py-1.5">{c.track}</td>
                      <td className="px-2 py-1.5">{c.match}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 border-2 border-ink bg-paper p-3 text-sm">
            <p className="text-ink">
              Proposed: <strong>{order.task}</strong> for {money(order.amount)} {CURRENCY}
            </p>
            <p className={`mt-1 font-mono text-xs uppercase ${verdict === "APPROVE" ? "text-verified" : verdict === "BLOCK" ? "text-blocked" : "text-review"}`}>
              Guardian: {verdict === "APPROVE" ? "approved, inside the signed limits" : verdict === "BLOCK" ? "blocked" : "needs your review"}
            </p>
            {order.verdict.reasons[0] && <p className="mt-1 text-ink-soft">{order.verdict.reasons[0]}</p>}
          </div>
          <p className="mt-2 text-xs text-ink-soft">The agent chose; you still lock the money and release it.{decision.source === "openai" ? " (Choice made by an AI model.)" : ""}</p>
          <button type="button" onClick={onOrders} className="mt-3 border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-authority">
            See the order →
          </button>
        </>
      )}
    </section>
  );
}
