"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { VerifyProofs } from "@/components/verify-proofs";
import type { Anchor } from "@/lib/anchor";
import type { WireTypedData } from "@/lib/capsule";
import { GENESIS, eventBody, sha256Hex, verifyEvents, type ChainEvent, type Check } from "@/lib/hashchain";

type GuardianInfo = {
  publicAddress: string | null;
  configured: boolean;
  error?: string | null;
  attestationSigner?: string | null;
  onChainAddress?: string | null;
  matchesOnChain?: boolean | null;
  mismatchReason?: string | null;
};

type Receipt = {
  orderId: string;
  status: string;
  category: string;
  amount: number;
  headHash: string | null;
  eventCount: number;
  deliverableSha256: string | null;
  anchors: Anchor[];
  capsule: { signer: string; signature: string; typedData: WireTypedData } | null;
  guardian?: GuardianInfo;
  events: ChainEvent[];
};

const LABEL: Record<string, string> = {
  GUARDIAN_DECISION: "Guardian checked the purchase",
  ESCROW_FUNDED: "Money locked in escrow",
  VENDOR_ACCEPTED: "Vendor accepted",
  DELIVERED: "Work delivered",
  DELIVERY_REJECTED: "Delivery sent back",
  PAYMENT_RELEASED: "Payment released",
  REFUNDED: "Money returned to the buyer",
  EXPIRED_REFUNDED: "Time ran out, money returned",
  CANCELLED: "Order cancelled",
};

/** Each event judged on its own, so every edited event lights up, not just the first one. */
async function perEvent(events: ChainEvent[]): Promise<{ ok: boolean; why: string | null }[]> {
  const out: { ok: boolean; why: string | null }[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.seq !== i + 1) out.push({ ok: false, why: "Number out of order" });
    else if (e.prevHash !== (i === 0 ? GENESIS : events[i - 1].hash)) out.push({ ok: false, why: "Link to the event before is broken" });
    else if ((await sha256Hex(e.prevHash + eventBody(e))) !== e.hash) out.push({ ok: false, why: "Content does not match its hash" });
    else out.push({ ok: true, why: null });
  }
  return out;
}

const when = (at: number) => new Date(at).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export function VerifyPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token ?? "");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [tampered, setTampered] = useState<{ events: ChainEvent[]; note: string } | null>(null);
  const [result, setResult] = useState<{ check: Check; rows: { ok: boolean; why: string | null }[] } | null>(null);
  const [fileResult, setFileResult] = useState<{ name: string; hash: string; match: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch(`/api/verify/${encodeURIComponent(token)}`, { cache: "no-store" });
        const d = await r.json();
        if (!live) return;
        if (!r.ok) return setError(d.error ?? "This link does not work.");
        setReceipt(d as Receipt);
      } catch {
        if (live) setError("Could not reach the server.");
      }
    })();
    return () => {
      live = false;
    };
  }, [token]);

  const shown = tampered?.events ?? receipt?.events ?? null;

  // The browser does the checking, with its own copy of the maths, not our server.
  useEffect(() => {
    if (!receipt || !shown) return;
    let live = true;
    void (async () => {
      const [check, rows] = await Promise.all([verifyEvents(shown, { headHash: receipt.headHash, count: receipt.eventCount }), perEvent(shown)]);
      if (live) setResult({ check, rows });
    })();
    return () => {
      live = false;
    };
  }, [receipt, shown]);

  const tamper = () => {
    if (!receipt) return;
    const copy = JSON.parse(JSON.stringify(receipt.events)) as ChainEvent[];
    const i = Math.max(0, copy.findIndex((e) => typeof e.payload.amount === "number"));
    const before = copy[i].payload.amount;
    if (typeof before === "number") {
      copy[i].payload = { ...copy[i].payload, amount: before + 1 };
      setTampered({ events: copy, note: `We changed event #${copy[i].seq}: amount ${before} became ${before + 1}. Nothing else.` });
    } else {
      copy[i].at += 1000;
      setTampered({ events: copy, note: `We moved event #${copy[i].seq} by one second. Nothing else.` });
    }
  };

  const dropNewest = () => {
    if (!receipt || receipt.events.length < 2) return;
    setTampered({ events: receipt.events.slice(0, -1), note: "We deleted the newest event. What is left is still a valid chain on its own." });
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !receipt?.deliverableSha256) return;
    const hash = await sha256Hex(await file.text());
    setFileResult({ name: file.name, hash, match: hash === receipt.deliverableSha256 });
  };

  const status = useMemo(() => {
    if (!result) return null;
    return result.check.ok ? { good: true, text: "The record checks out" } : { good: false, text: tampered ? "Tampering detected" : "This record has been changed" };
  }, [result, tampered]);

  return (
    <>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <header className="flex w-full items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 font-display text-2xl leading-none font-semibold tracking-[-0.035em] text-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.svg" alt="" aria-hidden="true" className="h-7 w-auto" />
          ProofPay
        </Link>
        <span className="border border-line px-2.5 py-1 font-mono text-[0.7rem] text-ink-soft">PUBLIC CHECK · no login needed</span>
      </header>

      <main className="mx-auto w-full max-w-[900px] space-y-6 px-5 pb-24 sm:px-8">
        <div>
          <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Verify a record</p>
          <h1 className="mt-1 font-display text-3xl leading-tight font-semibold tracking-[-0.04em] text-ink">Was this order&apos;s history changed?</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">
            Every step of an order is written to a chain where each entry contains a fingerprint of the one before it. Your browser re-does that maths right now, on this page. It does not take our word for it.
          </p>
        </div>

        {error && (
          <p role="alert" className="border-[3px] border-blocked bg-paper-raised p-5 text-blocked">
            {error}
          </p>
        )}
        {!receipt && !error && <p className="font-mono text-sm text-ink-soft">Loading the record…</p>}

        {receipt && shown && (
          <>
            <section aria-live="polite" className={`sketch-card bg-paper-raised p-6 ${status && !status.good ? "!shadow-[9px_9px_0_0_var(--blocked)]" : ""}`}>
              {!result ? (
                <p className="font-mono text-sm text-ink-soft">Checking every fingerprint in your browser…</p>
              ) : (
                <>
                  <p className={`font-display text-3xl font-semibold tracking-[-0.04em] ${status?.good ? "text-verified" : "text-blocked"}`}>
                    {status?.good ? "✓ " : "✗ "}
                    {status?.text}
                  </p>
                  <p className="mt-2 text-sm text-ink">
                    {status?.good
                      ? `All ${result.check.checked} entries match their fingerprints, follow each other in order, and the newest entry is the one that was recorded.`
                      : result.check.reason}
                  </p>
                  <dl className="mt-4 grid gap-x-8 gap-y-2 font-mono text-[0.75rem] text-ink-soft sm:grid-cols-2">
                    <div><dt>Order</dt><dd className="text-ink">{receipt.orderId}</dd></div>
                    <div><dt>Where it ended</dt><dd className="text-ink">{receipt.status}</dd></div>
                    <div><dt>Entries recorded</dt><dd className="text-ink">{receipt.eventCount}</dd></div>
                    <div><dt>Newest fingerprint recorded</dt><dd className="text-ink break-all">{receipt.headHash ? short(receipt.headHash) : "none"}</dd></div>
                  </dl>
                </>
              )}
              {tampered && (
                <p className="mt-4 border-2 border-review px-3 py-2 text-sm text-ink">
                  <strong>Experiment running.</strong> {tampered.note}{" "}
                  <button type="button" onClick={() => setTampered(null)} className="underline">Undo and check the real record</button>
                </p>
              )}
            </section>

            <VerifyProofs
              orderId={receipt.orderId}
              anchors={receipt.anchors ?? []}
              capsule={receipt.capsule}
              guardian={receipt.guardian ?? null}
              liveHead={shown.at(-1)?.hash ?? null}
              liveCount={shown.length}
              tampered={!!tampered}
            />

            <section aria-label="Entries">
              <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">The entries, oldest first</h2>
              <ol className="mt-4 space-y-3">
                {shown.map((e, i) => {
                  const row = result?.rows[i];
                  const bad = row && !row.ok;
                  return (
                    <li key={`${e.seq}-${e.hash}`} className={`border-[3px] bg-paper-raised p-4 ${bad ? "border-blocked" : "border-ink"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-ink">
                          <span className="mr-2 font-mono text-xs text-ink-soft">#{e.seq}</span>
                          {LABEL[e.type] ?? e.type}
                        </p>
                        <span className={`font-mono text-xs ${!row ? "text-ink-soft" : bad ? "text-blocked" : "text-verified"}`}>
                          {!row ? "checking…" : bad ? `✗ ${row.why}` : "✓ fingerprint matches"}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[0.7rem] text-ink-soft">
                        {when(e.at)} · by {e.actor}
                      </p>
                      <p className="mt-2 font-mono text-[0.72rem] break-all text-ink">
                        {Object.entries(e.payload).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${String(v)}`).join("  ·  ") || "no details"}
                      </p>
                      <p className="mt-2 font-mono text-[0.68rem] text-ink-soft" title={e.hash}>
                        fingerprint {short(e.hash)} ← built from {e.prevHash === GENESIS ? "the start" : short(e.prevHash)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="sketch-card sketch-card-sm bg-paper-raised p-5">
              <h2 className="font-display text-lg font-semibold text-ink">Try to cheat it</h2>
              <p className="mt-1 text-sm text-ink-soft">These change a private copy in your browser only, then run the same check again. The real record is not touched.</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" onClick={tamper} className="border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper">Change an amount</button>
                <button type="button" onClick={dropNewest} disabled={receipt.events.length < 2} className="border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-40">Delete the newest entry</button>
                {tampered && <button type="button" onClick={() => setTampered(null)} className="px-3 text-sm text-ink-soft underline">Undo</button>}
              </div>
            </section>

            <section className="sketch-card sketch-card-sm bg-paper-raised p-5">
              <h2 className="font-display text-lg font-semibold text-ink">Check the delivered file</h2>
              {receipt.deliverableSha256 ? (
                <>
                  <p className="mt-1 text-sm text-ink-soft">Choose the file you were given (a text, CSV, JSON or Markdown file). Your browser fingerprints it and compares with the one written when it was delivered. The file never leaves your computer.</p>
                  <input type="file" onChange={(e) => void onFile(e.target.files?.[0])} className="mt-3 block w-full text-sm" />
                  {fileResult && (
                    <p role="status" className={`mt-3 border-2 px-3 py-2 text-sm ${fileResult.match ? "border-verified text-verified" : "border-blocked text-blocked"}`}>
                      {fileResult.match ? "✓ This is exactly the file that was delivered." : "✗ This is not the delivered file, or it was edited."}
                      <span className="block font-mono text-[0.68rem] break-all text-ink-soft">{fileResult.name} · {fileResult.hash}</span>
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-sm text-ink-soft">Nothing has been delivered on this order yet.</p>
              )}
            </section>

            <section className="border-2 border-line-strong bg-paper-raised p-5 text-sm text-ink-soft">
              <h2 className="font-display text-lg font-semibold text-ink">Check it without us</h2>
              <p className="mt-1">
                The method is simple enough to redo anywhere. This runs on a computer with Python:
              </p>
              <pre className="mt-2 overflow-x-auto border border-line bg-paper p-3 font-mono text-xs text-ink">{`python3 tests/verify_chain.py --url ${typeof window === "undefined" ? "" : window.location.origin}/api/verify/${token}`}</pre>
              <h3 className="mt-4 font-medium text-ink">What this proves, and what it does not</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>It proves the steps below were recorded in this order and not changed, added or removed afterwards.</li>
                <li>It does not prove the work was good, or who anyone is in real life. Names and wallet addresses are left out on purpose.</li>
                <li>When an order has been anchored, the newest fingerprint is also written on a public test network, so even we cannot quietly rewrite it. Before anchoring, only our server holds it.</li>
              </ul>
            </section>
          </>
        )}
      </main>
    </>
  );
}
