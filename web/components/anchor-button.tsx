"use client";

import { useEffect, useState } from "react";
import { txUrl, type Anchor } from "@/lib/anchor";
import { api } from "@/lib/market-client";
import type { Order } from "@/lib/market";

type Status = { enabled: boolean; funded?: boolean };

/** Writes the order's newest fingerprint to Base Sepolia. Either side may press it. */
export function AnchorButton({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<Status>("/api/market/anchor").then((r) => r.ok && setStatus(r.data));
  }, []);
  const last: Anchor | undefined = order.anchors?.at(-1);
  const current = !!last && last.headHash === order.headHash;

  const go = async () => {
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}/anchor`, { body: {} });
    setBusy(false);
    if (r.ok) onChange(r.data);
    else setError(r.error);
  };

  return (
    <section className="border-2 border-dashed border-line-strong p-3">
      <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">Write it on a public chain</h3>
      {current && last ? (
        <p className="mt-1 text-sm text-ink">
          <span className="text-verified">✓ Anchored</span>
          {last.block ? ` in block ${last.block}` : ""} ·{" "}
          <a href={txUrl(last.tx)} target="_blank" rel="noreferrer" className="underline">
            see the transaction
          </a>
        </p>
      ) : status && !status.enabled ? (
        <p className="mt-1 text-sm text-ink-soft">Anchoring is off on this server (no relayer key set).</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-soft">Saves this order&apos;s newest fingerprint on Base Sepolia (a test network), so nobody can rewrite it later. Only a fingerprint goes on-chain: no names, no amounts.{last ? " The record has new entries since the last anchor." : ""}</p>
          <button type="button" disabled={busy || status?.funded === false} onClick={() => void go()} className="mt-2 border-2 border-ink bg-paper-raised px-3 py-1.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-50">
            {busy ? "Writing to the chain…" : "Anchor now"}
          </button>
          {status?.funded === false && <p className="mt-2 text-xs text-ink-soft">The relayer wallet has no test ETH yet.</p>}
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-blocked">{error}</p>}
    </section>
  );
}
