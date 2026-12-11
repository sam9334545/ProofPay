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

type WalletBalanceStatus =
  | { ok: true; address: string; balance: number }
  | { ok: false; address: string; error: string };

type ContractsWalletResponse = {
  network?: string;
  wallet?: {
    available: boolean;
    ownerWallet?: WalletBalanceStatus;
    agentWallet?: WalletBalanceStatus | null;
  };
};

const shortHex = (h: string, front = 6, back = 4) => (h.length > front + back + 2 ? `${h.slice(0, front)}…${h.slice(-back)}` : h);

const row = (k: string, v: React.ReactNode) => (
  <div className="flex items-start justify-between gap-4 py-2">
    <dt className="shrink-0 text-ink-soft">{k}</dt>
    <dd className="text-right font-mono text-[0.78rem] break-all text-ink">{v}</dd>
  </div>
);

function HexValue({ value, front = 12, back = 4 }: { value: string; front?: number; back?: number }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <span title={value}>{expanded ? value : shortHex(value, front, back)}</span>
      <span className="inline-flex gap-2 text-[0.65rem] text-ink-soft">
        <button type="button" onClick={() => setExpanded((x) => !x)} className="underline hover:text-ink">
          {expanded ? "Hide" : "Full"}
        </button>
        <button type="button" onClick={copy} className="underline hover:text-ink">
          {copied ? "Copied" : "Copy"}
        </button>
      </span>
    </span>
  );
}

function WalletBalanceCell({
  address,
  loading,
  status,
  fetchError,
}: {
  address?: string;
  loading: boolean;
  status?: WalletBalanceStatus | null;
  fetchError: string;
}) {
  if (!address || address === `0x${"0".repeat(40)}`) {
    return <span className="text-ink-soft">Not assigned</span>;
  }

  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      {loading ? (
        <span className="text-ink-soft">Loading balance…</span>
      ) : fetchError ? (
        <span className="text-blocked" title={fetchError}>Balance unavailable</span>
      ) : status?.ok ? (
        <span className="font-semibold text-ink">{money(status.balance)} {CURRENCY}</span>
      ) : (
        <span className="text-blocked" title={status?.error || "Could not read wallet balance"}>
          {status?.error ? `Unavailable (${status.error})` : "Balance unavailable"}
        </span>
      )}
      <span className="text-[0.68rem] text-ink-soft">
        <HexValue value={address} front={6} back={4} />
      </span>
    </span>
  );
}

/**
 * The owner signs an agent's limits (EIP-712 v2) and authorizes its independent agent wallet.
 * Shows plain-English meaning first, then every typed-data field bound to the MissionRegistry contract.
 */
export function SignCapsule({ agent, address, onSigned, onClose }: { agent: Agent; address: string; onSigned: (a: Agent) => void; onClose: () => void }) {
  const [req, setReq] = useState<Req | null>(null);
  const [busy, setBusy] = useState(false);
  const [stepNote, setStepNote] = useState("");
  const [error, setError] = useState("");
  const [balLoading, setBalLoading] = useState(true);
  const [balError, setBalError] = useState("");
  const [ownerBal, setOwnerBal] = useState<WalletBalanceStatus | null>(null);
  const [agentBal, setAgentBal] = useState<WalletBalanceStatus | null>(null);

  // Lock background page scroll while modal is open so scrolling stays inside the dialog.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const w = window as unknown as { diveLenis?: { stop?: () => void; start?: () => void } };
    w.diveLenis?.stop?.();
    return () => {
      document.body.style.overflow = prevOverflow;
      w.diveLenis?.start?.();
    };
  }, []);

  // Fetch typed data to sign and independently load both wallet balances whenever the modal opens.
  useEffect(() => {
    let live = true;
    void api<Req>(`/api/market/agents/${agent.id}/sign`).then(async (r) => {
      if (!live) return;
      if (!r.ok) {
        setError(r.error);
        setBalLoading(false);
        return;
      }
      setReq(r.data);
      const msg = r.data.typedData.message as Record<string, unknown> | undefined;
      const resolvedOwner = typeof msg?.owner === "string" ? msg.owner : address;
      const resolvedAgent = typeof msg?.agentWallet === "string" ? msg.agentWallet : agent.agentWallet;
      const qs = new URLSearchParams();
      if (resolvedAgent && /^0x[0-9a-fA-F]{40}$/.test(resolvedAgent)) {
        qs.set("agentWallet", resolvedAgent);
      }
      try {
        const res = await fetch(`/api/market/contracts?${qs.toString()}`, { cache: "no-store" });
        const data = (await res.json()) as ContractsWalletResponse & { error?: string };
        if (!live) return;
        if (!res.ok) {
          setBalError(data.error ?? "Failed to load wallet balances.");
          setOwnerBal(null);
          setAgentBal(null);
        } else {
          setOwnerBal(data.wallet?.ownerWallet ?? { ok: false, address: resolvedOwner, error: "Owner balance unavailable." });
          setAgentBal(data.wallet?.agentWallet ?? null);
        }
      } catch {
        if (live) setBalError("Could not reach server to fetch balances.");
      } finally {
        if (live) setBalLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [agent.id, address, agent.agentWallet]);

  const m = req?.typedData.message as Record<string, unknown> | undefined;
  const ownerAddr = typeof m?.owner === "string" ? m.owner : address;
  const agentWalletAddr = typeof m?.agentWallet === "string" ? m.agentWallet : agent.agentWallet;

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

  const domain = req?.typedData.domain as Record<string, unknown> | undefined;
  const perTxCap = Number(m?.perTxCapCents ?? 0) / 100;
  const reviewAbove = Number(m?.reviewAboveCents ?? 0) / 100;
  const vendors = Array.isArray(m?.allowedVendors) ? (m.allowedVendors as string[]) : [];
  const validUntilText = m?.expiresAt
    ? new Date(Number(m.expiresAt) * 1000).toLocaleString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Sign ${agent.name}'s limits`}
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-ink/40 p-4"
    >
      <div
        data-lenis-prevent
        className="sketch-card w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain bg-paper-raised p-5 sm:p-6 font-sans"
      >
        <p className="font-mono text-[0.7rem] text-ink-soft uppercase">EIP-712 v2 · Sign with your wallet</p>
        <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">Sign {agent.name}&apos;s limits</h2>
        {req && <p className="mt-3 border-l-4 border-verified bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{req.summary}</p>}

        {m && (
          <dl className="mt-4 divide-y divide-line border-y border-line text-sm">
            {row("Your wallet", <WalletBalanceCell address={ownerAddr} loading={balLoading} status={ownerBal} fetchError={balError} />)}
            {row("Agent wallet", <WalletBalanceCell address={agentWalletAddr} loading={balLoading} status={agentBal} fetchError={balError} />)}
            {row("Agent", `${String(m.name)} (${String(m.agentId)})`)}
            {row("Can only buy", categoryLabel(m.category as Category))}
            {row("Budget", `${money(Number(m.budgetCents) / 100)} ${CURRENCY}`)}
            {row("Per-purchase cap", perTxCap > 0 ? `${money(perTxCap)} ${CURRENCY}` : "No per-tx cap")}
            {row("Owner approval above", reviewAbove > 0 ? `${money(reviewAbove)} ${CURRENCY}` : agent.mode === "ask_owner" ? "Every purchase (Ask-Owner)" : "None")}
            {row("Allowed vendors", vendors.length ? `${vendors.length} wallet(s)` : "Any active vendor")}
            {row("Valid until", validUntilText)}
            {row(
              "Helper of",
              m.parentCapsuleHash === `0x${"0".repeat(64)}` ? "Nobody (main agent)" : <HexValue value={String(m.parentCapsuleHash)} front={12} back={6} />
            )}
            {domain?.verifyingContract ? row("Verifying contract", <HexValue value={String(domain.verifyingContract)} front={12} back={6} />) : null}
            {row("Job text fingerprint", <HexValue value={String(m.capsuleHash)} front={14} back={6} />)}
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
          <button type="button" data-guide="sign-confirm" onClick={sign} disabled={busy || !req} className="flex-1 border-2 border-ink bg-ink px-5 py-3 text-sm font-medium text-paper hover:bg-authority disabled:opacity-40">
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
