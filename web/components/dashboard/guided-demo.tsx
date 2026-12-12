"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { privateKeyToAccount } from "viem/accounts";
import { api } from "@/lib/market-client";
import type { Agent } from "@/lib/agents";
import type { Order, Service } from "@/lib/market";
import { demoProgress } from "@/lib/guide";

type Props = {
  agents: Agent[];
  orders: Order[];
  services: Service[];
  onSignAgent: (a: Agent) => void;
  onRevokeAgent: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenOrder: (id: string) => void;
};

// Public Hardhat/Anvil TEST-ONLY keys (never hold real funds; active only when DEMO_MODE=1).
const DEMO_CLEANCO_KEY = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as const;
const DEMO_STREAMFLIX_KEY = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" as const;
const DEMO_SETUP_MSG = "ProofPay DEMO vendor setup";

/**
 * Guided 4-Minute Acme Demo Walkthrough (active only when DEMO_MODE=1).
 * Uses clearly flagged [DEMO] test-wallet vendors with EIP-191 signatures,
 * while every owner control point stays manual!
 */
export function GuidedDemo({ agents, orders, services, onSignAgent, onRevokeAgent, onRefresh, onOpenOrder }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    void fetch("/api/market/demo/scenario", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d: { enabled?: boolean }) => {
        if (live) setEnabled(!!d.enabled);
      })
      .catch(() => {
        if (live) setEnabled(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const { agentA, helperB, cleanSvc, streamSvc, blockedOrder, legitOrder, done } = demoProgress(agents, orders, services);

  const signSetup = async () => {
    const cleanSignature = await privateKeyToAccount(DEMO_CLEANCO_KEY).signMessage({ message: DEMO_SETUP_MSG });
    const streamSignature = await privateKeyToAccount(DEMO_STREAMFLIX_KEY).signMessage({ message: DEMO_SETUP_MSG });
    return { cleanSignature, streamSignature };
  };

  const restoreDemoService = async (step: "attempt_blocked" | "propose_legit"): Promise<string | null> => {
    const setupRes = await api<{ cleanService?: { id: string }; streamService?: { id: string } }>("/api/market/demo/scenario", {
      body: { step: "setup", ...(await signSetup()) },
    });
    if (!setupRes.ok) {
      setError(setupRes.error);
      return null;
    }
    const restoredId = step === "propose_legit" ? setupRes.data.cleanService?.id : setupRes.data.streamService?.id;
    if (!restoredId) {
      setError("Could not restore the [DEMO] listing. Try Reset demo.");
      return null;
    }
    return restoredId;
  };

  const call = async <T,>(step: string, body: Record<string, unknown> = {}) => {
    setBusy(true);
    setError("");
    setNote("");
    let payload: Record<string, unknown> = { step, ...body };
    if (step === "setup") {
      payload = { ...payload, ...(await signSetup()) };
    } else if ((step === "attempt_blocked" || step === "propose_legit") && !body.serviceId) {
      const restoredId = await restoreDemoService(step);
      if (!restoredId) {
        setBusy(false);
        return null;
      }
      payload = { ...payload, serviceId: restoredId };
    } else if (step === "vendor_deliver" && typeof body.orderId === "string" && legitOrder) {
      const vendorSignature = await privateKeyToAccount(DEMO_CLEANCO_KEY).signMessage({
        message: `ProofPay DEMO vendor_deliver:${body.orderId}:${legitOrder.vendor}`,
      });
      payload = { ...payload, vendorSignature };
    }
    let r = await api<T>("/api/market/demo/scenario", { body: payload });
    // If another non-DEMO request purged [DEMO] services from a shared DB while this page was open, restore and retry once.
    if (!r.ok && r.status === 404 && (step === "attempt_blocked" || step === "propose_legit")) {
      const restoredId = await restoreDemoService(step);
      if (restoredId) {
        r = await api<T>("/api/market/demo/scenario", { body: { ...payload, serviceId: restoredId } });
      }
    }
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    await onRefresh();
    return r.data;
  };

  if (enabled === false) {
    return (
      <section aria-label="Guided 4-minute demo disabled" className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <p className="font-mono text-[0.68rem] text-ink-soft uppercase">DEMO Mode Disabled</p>
        <h2 className="mt-1 font-display text-lg font-semibold text-ink">Guided Demo Walkthrough is turned off</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Set <code className="font-mono">DEMO_MODE=1</code> in <code className="font-mono">web/.env.local</code> to enable the synthetic Acme DEMO scenario. Real independent vendors and real sign-in remain active.
        </p>
      </section>
    );
  }

  const [step1Done, step2Done, step3Done, step4Done, step5Done, step6Done, step7Done] = done;

  const steps = [
    { n: 1, title: "Setup & sign Agent A (₹5,000 DemoINR)", done: step1Done },
    { n: 2, title: "Delegate & sign Helper B (₹1,500 DemoINR)", done: step2Done },
    { n: 3, title: "Helper B attempts StreamFlix (₹1,500) → BLOCKED", done: step3Done },
    { n: 4, title: "Owner revokes Helper B (cascading)", done: step4Done },
    { n: 5, title: "Agent A proposes CleanCo (₹1,400) & owner funds", done: step5Done },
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
          <p className="font-mono text-[0.68rem] text-verified uppercase">Guided DEMO · Acme scenario (DEMO_MODE=1)</p>
          <h2 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-ink">Walk through ProofPay end to end [DEMO]</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Uses clearly labelled <strong>[DEMO]</strong> test-wallet vendors with EIP-191 signatures, synthetic sample CSV rows (<code className="font-mono">user1@example.com</code>), and manual human approvals at every money-moving step.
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
                  <button type="button" disabled={busy} data-guide="demo-setup" onClick={() => void call("setup")} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority disabled:opacity-50">
                    1. Create Acme setup
                  </button>
                ) : (
                  <button type="button" data-guide="demo-sign-a" onClick={() => onSignAgent(agentA)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                    Sign Agent A (manual)
                  </button>
                )}
              </div>
            )}

            {st.n === 2 && step1Done && !step2Done && (
              <div className="flex gap-2">
                {!helperB ? (
                  <button type="button" disabled={busy} data-guide="demo-create-helper" onClick={() => void call("create_helper", { parentId: agentA!.id })} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority disabled:opacity-50">
                    Create Helper B (₹1,500)
                  </button>
                ) : (
                  <button type="button" data-guide="demo-sign-b" onClick={() => onSignAgent(helperB)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                    Sign Helper B (manual)
                  </button>
                )}
              </div>
            )}

            {st.n === 3 && step2Done && !step3Done && helperB && (
              <button
                type="button"
                disabled={busy}
                data-guide="demo-block" onClick={() => void call("attempt_blocked", { agentId: helperB.id, serviceId: streamSvc?.id })}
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
              <button type="button" disabled={busy} data-guide="demo-revoke" onClick={() => void onRevokeAgent(helperB.id)} className="border-2 border-blocked px-3 py-1.5 text-xs font-medium text-blocked hover:bg-blocked hover:text-paper">
                Revoke Helper B (manual)
              </button>
            )}

            {st.n === 5 && step4Done && !step5Done && agentA && (
              !legitOrder ? (
                <button
                  type="button"
                  disabled={busy}
                  data-guide="demo-propose" onClick={() => void call("propose_legit", { agentId: agentA.id, serviceId: cleanSvc?.id })}
                  className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper disabled:opacity-50"
                >
                  Agent A proposes CleanCo (₹1,400)
                </button>
              ) : (
                <button type="button" data-guide="demo-open-order" onClick={() => onOpenOrder(legitOrder.id)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                  Open order & fund escrow (manual)
                </button>
              )
            )}

            {st.n === 6 && step5Done && !step6Done && legitOrder && (
              legitOrder.status === "PENDING" || legitOrder.status === "ACCEPTED" ? (
                <button
                  type="button"
                  disabled={busy}
                  data-guide="demo-deliver" onClick={() => void call("vendor_deliver", { orderId: legitOrder.id })}
                  className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper"
                >
                  Have CleanCo deliver CSV
                </button>
              ) : (
                <button type="button" data-guide="demo-inspect" onClick={() => onOpenOrder(legitOrder.id)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper">
                  Inspect CSV & release payout (manual)
                </button>
              )
            )}

            {st.n === 7 && step6Done && legitOrder && (
              <div className="flex flex-wrap items-center gap-2">
                {!legitOrder.shareToken && (
                  <button type="button" disabled={busy} data-guide="demo-anchor" onClick={() => void shareAndAnchor()} className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper">
                    Anchor & create verify link
                  </button>
                )}
                {legitOrder.shareToken && (
                  <Link data-guide="demo-verify" href={`/verify/${legitOrder.shareToken}`} target="_blank" className="border-2 border-verified px-3 py-1.5 text-xs font-medium text-verified hover:bg-verified hover:text-paper">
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
