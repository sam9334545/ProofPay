"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/market-client";
import type { Agent } from "@/lib/agents";
import type { Order, Service } from "@/lib/market";

type Props = {
  agents: Agent[];
  orders: Order[];
  services: Service[];
  onSignAgent: (a: Agent) => void;
  onRevokeAgent: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenOrder: (id: string) => void;
};

/**
 * Guided 4-Minute Acme Demo Walkthrough (SKILL §11.3 / HANDOFF §6.5).
 * Every owner control point (signing, revoking, funding, releasing) stays manual!
 */
export function GuidedDemo({ agents, orders, services, onSignAgent, onRevokeAgent, onRefresh, onOpenOrder }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const agentA = agents.find((a) => a.name === "Agent A (Acme)");
  const helperB = agents.find((a) => a.name === "Helper B");
  const cleanSvc = services.find((s) => s.title === "Q3 Customer Dataset Cleaning");
  const streamSvc = services.find((s) => s.title === "4K Streaming Team Bundle");

  const blockedOrder = orders.find((o) => helperB && o.agentId === helperB.id && o.status === "BLOCKED");
  const legitOrder = orders.find((o) => agentA && o.agentId === agentA.id && cleanSvc && o.serviceId === cleanSvc.id);

  const call = async <T,>(step: string, body: Record<string, unknown> = {}) => {
    setBusy(true);
    setError("");
    setNote("");
    const r = await api<T>("/api/market/demo/scenario", { body: { step, ...body } });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    await onRefresh();
    return r.data;
  };

  const step1Done = !!agentA?.capsule;
  const step2Done = !!helperB?.capsule;
  const step3Done = !!blockedOrder;
  const step4Done = !!helperB && helperB.status === "revoked";
  const step5Done = !!legitOrder && legitOrder.status !== "PROPOSED" && legitOrder.status !== "BLOCKED";
  const step6Done = !!legitOrder && legitOrder.status === "RELEASED";
  const step7Done = !!legitOrder && (legitOrder.anchors?.length ?? 0) > 0 && !!legitOrder.shareToken;

  const steps = [
    { n: 1, title: "Setup & sign Agent A ($5,000 DemoUSD)", done: step1Done },
    { n: 2, title: "Delegate & sign Helper B ($1,500 DemoUSD)", done: step2Done },
    { n: 3, title: "Helper B attempts StreamFlix ($1,500) → BLOCKED", done: step3Done },
    { n: 4, title: "Owner revokes Helper B (cascading)", done: step4Done },
    { n: 5, title: "Agent A proposes CleanCo ($1,400) & owner funds", done: step5Done },
    { n: 6, title: "CleanCo delivers CSV & owner releases payout", done: step6Done },
    { n: 7, title: "Anchor proof & generate public verify link", done: step7Done },
  ];

  const shareAndAnchor = async () => {
    if (!legitOrder) return;
    setBusy(true);
    setError("");
    if (!legitOrder.shareToken) {
      await api(`/api/market/orders/${legitOrder.id}/share`, { body: { action: "create" } });
    }
    if ((legitOrder.anchors?.length ?? 0) === 0) {
      const a = await api(`/api/market/orders/${legitOrder.id}/anchor`, { body: {} });
      if (!a.ok) setNote(`Share link created. Chain anchor note: ${a.error}`);
    }
    await onRefresh();
    setBusy(false);
  };

  return (
    <section aria-label="Guided 4-minute demo" className="sketch-card sketch-card-sm bg-paper-raised p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[0.68rem] text-verified uppercase">Guided 4-minute demo · Acme scenario</p>
          <h2 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-ink">Walk through ProofPay end to end</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Uses real vendor accounts, real EIP-712 v2 wallet signatures, and manual human approvals at every money-moving step.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void call("reset")}
          className="border-2 border-line-strong px-3 py-1.5 text-xs font-medium text-ink-soft hover:border-ink hover:text-ink"
        >
          Reset demo
        </button>
      </div>

      <ol className="mt-4 space-y-2.5 text-sm">
        {steps.map((st) => (
          <li key={st.n} className="flex flex-wrap items-center justify-between gap-3 border border-line bg-paper px-3 py-2.5">
            <span className="flex items-center gap-2.5 text-ink">
              <span className={`grid h-6 w-6 shrink-0 place-items-center border-2 border-ink font-mono text-xs ${st.done ? "bg-verified text-paper" : "bg-paper-raised"}`}>
                {st.done ? "✓" : st.n}
              </span>
              <span className={st.done ? "text-ink-soft line-through" : "font-medium"}>{st.title}</span>
            </span>

            {st.n === 1 && !step1Done && (
              <div className="flex gap-2">
                {!agentA ? (
                  <button type="button" disabled={busy} onClick={() => void call("setup")} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority disabled:opacity-50">
                    1. Create Acme setup
                  </button>
                ) : (
                  <button type="button" onClick={() => onSignAgent(agentA)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                    Sign Agent A (manual)
                  </button>
                )}
              </div>
            )}

            {st.n === 2 && step1Done && !step2Done && (
              <div className="flex gap-2">
                {!helperB ? (
                  <button type="button" disabled={busy} onClick={() => void call("create_helper", { parentId: agentA!.id })} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority disabled:opacity-50">
                    Create Helper B ($1,500)
                  </button>
                ) : (
                  <button type="button" onClick={() => onSignAgent(helperB)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                    Sign Helper B (manual)
                  </button>
                )}
              </div>
            )}

            {st.n === 3 && step2Done && !step3Done && streamSvc && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void call("attempt_blocked", { agentId: helperB!.id, serviceId: streamSvc.id })}
                className="border-2 border-blocked bg-blocked px-3 py-1.5 text-xs font-medium text-paper disabled:opacity-50"
              >
                Simulate bad purchase (StreamFlix)
              </button>
            )}

            {st.n === 3 && step3Done && blockedOrder && (
              <button type="button" onClick={() => onOpenOrder(blockedOrder.id)} className="text-xs font-medium text-blocked underline">
                Inspect BLOCKED + EVM revert
              </button>
            )}

            {st.n === 4 && step3Done && !step4Done && helperB && (
              <button type="button" disabled={busy} onClick={() => void onRevokeAgent(helperB.id)} className="border-2 border-blocked px-3 py-1.5 text-xs font-medium text-blocked hover:bg-blocked hover:text-paper">
                Revoke Helper B (manual)
              </button>
            )}

            {st.n === 5 && step4Done && !step5Done && cleanSvc && agentA && (
              !legitOrder ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void call("propose_legit", { agentId: agentA.id, serviceId: cleanSvc.id })}
                  className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper"
                >
                  Agent A proposes CleanCo ($1,400)
                </button>
              ) : (
                <button type="button" onClick={() => onOpenOrder(legitOrder.id)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                  Open order & fund escrow (manual)
                </button>
              )
            )}

            {st.n === 6 && step5Done && !step6Done && legitOrder && (
              legitOrder.status === "PENDING" || legitOrder.status === "ACCEPTED" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void call("vendor_deliver", { orderId: legitOrder.id })}
                  className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper"
                >
                  Have CleanCo deliver CSV
                </button>
              ) : (
                <button type="button" onClick={() => onOpenOrder(legitOrder.id)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                  Inspect CSV & release payout (manual)
                </button>
              )
            )}

            {st.n === 7 && step6Done && legitOrder && (
              <div className="flex flex-wrap items-center gap-2">
                {!legitOrder.shareToken && (
                  <button type="button" disabled={busy} onClick={() => void shareAndAnchor()} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper">
                    Anchor & create verify link
                  </button>
                )}
                {legitOrder.shareToken && (
                  <Link href={`/verify/${legitOrder.shareToken}`} target="_blank" className="border-2 border-verified px-3 py-1.5 text-xs font-medium text-verified hover:bg-verified hover:text-paper">
                    Open public verify page →
                  </Link>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>

      {note && <p className="mt-3 text-xs text-ink-soft">{note}</p>}
      {error && <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-xs text-blocked">{error}</p>}
    </section>
  );
}
