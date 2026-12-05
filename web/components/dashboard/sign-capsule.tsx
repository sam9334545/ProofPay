"use client";

import { useEffect, useState } from "react";
import { CURRENCY, categoryLabel, money, type Agent, type Category } from "@/lib/agents";
import type { AnyTypedData, WireTypedData } from "@/lib/capsule";
import { api } from "@/lib/market-client";
import { signerFor } from "@/lib/wallet-client";

type Req = {
  agentId: string;
  nonce: string;
  typedData: WireTypedData;
  summary: string;
  registration?: { typedData: AnyTypedData; agentWallet: string; nonce: string; deadline: number };
};

const row = (k: string, v: React.ReactNode) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-ink-soft">{k}</dt>
    <dd className="text-right font-mono text-[0.78rem] break-all text-ink">{v}</dd>
  </div>
);

/**
 * The owner signs an agent's limits (EIP-712 v2) and authorizes its independent agent wallet.
 * Shows plain-English meaning first, then every typed-data field bound to the MissionRegistry contract.
 */
export function SignCapsule({ agent, address, onSigned, onClose }: { agent: Agent; address: string; onSigned: (a: Agent) => void; onClose: () => void }) {
  const [req, setReq] = useState<Req | null>(null);
  const [busy, setBusy] = useState(false);
  const [stepNote, setStepNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void api<Req>(`/api/market/agents/${agent.id}/sign`).then((r) => {
      if (!live) return;
      if (r.ok) setReq(r.data);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [agent.id]);

  const sign = async () => {
    if (!req) return;
    setBusy(true);
    setError("");
    try {
      const signer = await signerFor(address);
      if (!signer) throw Object.assign(new Error("no wallet"), { code: "NO_WALLET" });

      let registrationSignature: string | undefined;
      if (req.registration) {
        setStepNote("1/2: Authorizing independent agent wallet identity…");
        registrationSignature = await signer.signTypedData(req.registration.typedData);
      }

      setStepNote(req.registration ? "2/2: Signing EIP-712 v2 Mission Capsule limits…" : "Signing EIP-712 v2 Mission Capsule limits…");
      const signature = await signer.signTypedData(req.typedData as unknown as AnyTypedData);
      const r = await api<Agent>(`/api/market/agents/${agent.id}/sign`, {
        body: { signature, ...(registrationSignature ? { registrationSignature } : {}) },
      });
      if (!r.ok) throw new Error(r.error);
      onSigned(r.data);
    } catch (err) {
      const e = err as { code?: number | string; message?: string };
      setError(
        e.code === 4001 || e.code === "ACTION_REJECTED"
          ? "You cancelled in your wallet. Nothing was signed, and this agent still cannot spend."
          : e.code === "NO_WALLET"
            ? "The wallet for this account is not in this browser. Log in again with the wallet you signed up with."
            : e.code === -32002
              ? "Your wallet already has a request open. Finish or reject it, then try again."
              : (e.message ?? "Could not sign. Please try again.")
      );
    } finally {
      setBusy(false);
      setStepNote("");
    }
  };

  const m = req?.typedData.message as Record<string, unknown> | undefined;
  const domain = req?.typedData.domain as Record<string, unknown> | undefined;
  const perTxCap = Number(m?.perTxCapCents ?? 0) / 100;
  const reviewAbove = Number(m?.reviewAboveCents ?? 0) / 100;
  const vendors = Array.isArray(m?.allowedVendors) ? (m.allowedVendors as string[]) : [];

  return (
    <div role="dialog" aria-modal="true" aria-label={`Sign ${agent.name}'s limits`} className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-ink/40 px-4 py-6 sm:items-center">
      <div className="sketch-card my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto bg-paper-raised p-5 sm:p-6 font-sans">
        <p className="font-mono text-[0.7rem] text-ink-soft uppercase">EIP-712 v2 · Sign with your wallet</p>
        <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">Sign {agent.name}&apos;s limits</h2>
        {req && <p className="mt-3 border-l-4 border-verified bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{req.summary}</p>}

        {m && (
          <dl className="mt-4 divide-y divide-line border-y border-line text-sm">
            {row("Your wallet", String(m.owner))}
            {row("Agent wallet", String(m.agentWallet ?? "none"))}
            {row("Agent", `${String(m.name)} (${String(m.agentId)})`)}
            {row("Can only buy", categoryLabel(m.category as Category))}
            {row("Budget", `${money(Number(m.budgetCents) / 100)} ${CURRENCY}`)}
            {row("Per-purchase cap", perTxCap > 0 ? `${money(perTxCap)} ${CURRENCY}` : "No per-tx cap")}
            {row("Owner approval above", reviewAbove > 0 ? `${money(reviewAbove)} ${CURRENCY}` : agent.mode === "ask_owner" ? "Every purchase (Ask-Owner)" : "None")}
            {row("Allowed vendors", vendors.length ? `${vendors.length} wallet(s)` : "Any active vendor")}
            {row("Valid until", new Date(Number(m.expiresAt) * 1000).toLocaleString())}
            {row("Helper of", m.parentCapsuleHash === `0x${"0".repeat(64)}` ? "Nobody (main agent)" : `${String(m.parentCapsuleHash).slice(0, 12)}…`)}
            {domain?.verifyingContract ? row("Verifying contract", `${String(domain.verifyingContract).slice(0, 12)}…`) : null}
            {row("Job text fingerprint", `${String(m.capsuleHash).slice(0, 14)}…`)}
          </dl>
        )}
        <p className="mt-3 text-xs text-ink-soft">
          Your wallet displays these exact v2 fields bound to MissionRegistry (verifyingContract + chainId). The private job text stays off-chain; only its hash is signed. Signing costs nothing and moves no money.
        </p>

        {stepNote && <p className="mt-3 font-mono text-xs text-verified">{stepNote}</p>}
        {error && (
          <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">
            {error}
          </p>
        )}
        <div className="mt-5 flex items-center gap-4">
          <button type="button" onClick={sign} disabled={busy || !req} className="flex-1 border-2 border-ink bg-ink px-5 py-3 text-sm font-medium text-paper hover:bg-authority disabled:opacity-40">
            {busy ? "Waiting for your wallet…" : req?.registration ? "Register wallet & sign v2 limits" : "Sign v2 limits with my wallet"}
          </button>
          <button type="button" onClick={onClose} className="text-sm text-ink-soft underline">
            Later
          </button>
        </div>
        <p className="mt-3 text-xs text-ink-soft">Until signed, this agent cannot spend.</p>
      </div>
    </div>
  );
}
