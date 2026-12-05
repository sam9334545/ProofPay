"use client";

import { useState } from "react";
import { api } from "@/lib/market-client";

/** Lets the owner or vendor hand anyone a link to check that this order's record is untouched. */
export function ShareReceipt({ orderId, token, onChange }: { orderId: string; token?: string; onChange: (token: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const url = token && typeof window !== "undefined" ? `${window.location.origin}/verify/${token}` : "";

  const act = async (action: "create" | "revoke") => {
    setBusy(true);
    setError("");
    const r = await api<{ token: string | null }>(`/api/market/orders/${orderId}/share`, { body: { action } });
    setBusy(false);
    if (r.ok) onChange(r.data.token);
    else setError(r.error);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy. Select the link and copy it by hand.");
    }
  };

  return (
    <section className="border-2 border-dashed border-line-strong p-3">
      <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">Prove it to someone else</h3>
      {token ? (
        <>
          <p className="mt-1 break-all border border-line bg-paper px-2 py-1.5 font-mono text-xs text-ink">{url}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <button type="button" onClick={copy} className="border-2 border-ink bg-paper-raised px-3 py-1.5 font-medium text-ink hover:bg-ink hover:text-paper">{copied ? "Copied ✓" : "Copy link"}</button>
            <a href={url} target="_blank" rel="noreferrer" className="underline">Open the check</a>
            <button type="button" disabled={busy} onClick={() => void act("revoke")} className="text-ink-soft underline">Turn the link off</button>
          </div>
          <p className="mt-2 text-[0.7rem] text-ink-soft">Anyone with this link can see the steps and amounts of this order and the owner&apos;s signing wallet (needed to check the signature), but no names.</p>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-soft">Make a link that lets anyone check, in their own browser, that this order&apos;s record was not changed.</p>
          <button type="button" disabled={busy} onClick={() => void act("create")} className="mt-2 border-2 border-ink bg-paper-raised px-3 py-1.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-50">
            {busy ? "Creating…" : "Create verification link"}
          </button>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-blocked">{error}</p>}
    </section>
  );
}
