"use client";

import { useEffect, useState } from "react";
import { fetchTx, matchAnchor, txUrl, type Anchor, type AnchorCheck } from "@/lib/anchor";
import { recoverSigner, type WireTypedData } from "@/lib/capsule";

type Capsule = { signer: string; signature: string; typedData: WireTypedData };
type GuardianInfo = {
  publicAddress: string | null;
  configured: boolean;
  error?: string | null;
  attestationSigner?: string | null;
  onChainAddress?: string | null;
  matchesOnChain?: boolean | null;
  mismatchReason?: string | null;
};
type Props = { orderId: string; anchors: Anchor[]; capsule: Capsule | null; guardian?: GuardianInfo | null; liveHead: string | null; liveCount: number; tampered: boolean };

const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

/** Two checks a stranger can run without trusting us: the owner's signature, and the copy written on a public chain. */
export function VerifyProofs({ orderId, anchors, capsule, guardian, liveHead, liveCount, tampered }: Props) {
  const [budgetEdit, setBudgetEdit] = useState(false);
  const [sig, setSig] = useState<{ ok: boolean; signer: string | null } | null>(null);
  const [chain, setChain] = useState<(AnchorCheck & { tx: string }) | { pending: true } | { error: string } | null>(null);

  useEffect(() => {
    if (!capsule) return;
    let live = true;
    const baseMsg = capsule.typedData.message as Record<string, unknown>;
    const td = (budgetEdit
      ? { ...capsule.typedData, message: { ...baseMsg, budgetCents: String(Number(baseMsg.budgetCents) * 10) } }
      : capsule.typedData) as WireTypedData;
    void recoverSigner(td, capsule.signature).then((s) => live && setSig({ ok: !!s && s === capsule.signer.toLowerCase(), signer: s }));
    return () => {
      live = false;
    };
  }, [capsule, budgetEdit]);

  const last = anchors.at(-1);
  useEffect(() => {
    if (!last || !liveHead) return;
    let live = true;
    fetchTx(last.tx)
      .then((tx) => live && setChain({ ...matchAnchor(tx, { orderId, headHash: liveHead, count: liveCount }), tx: last.tx }))
      .catch(() => live && setChain({ error: "Could not reach the public test network from here." }));
    return () => {
      live = false;
    };
  }, [last, orderId, liveHead, liveCount]);

  return (
    <>
      <section className="sketch-card sketch-card-sm bg-paper-raised p-5" aria-label="Signed limits">
        <h2 className="font-display text-lg font-semibold text-ink">Did the owner sign this agent&apos;s limits?</h2>
        {!capsule ? (
          <p className="mt-1 text-sm text-ink-soft">No signed limits are attached to this order.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-soft">Your browser recovers the wallet that made the signature, using only the public signed fields. The task text stays private; only its fingerprint is signed.</p>
            <p role="status" className={`mt-3 border-2 px-3 py-2 text-sm ${!sig ? "border-line text-ink-soft" : sig.ok ? "border-verified text-verified" : "border-blocked text-blocked"}`}>
              {!sig ? "Checking the signature…" : sig.ok ? `✓ Signed by wallet ${short(capsule.signer)}. The limits below are exactly what they signed.` : "✗ This signature does not match these limits. They were changed after signing."}
            </p>
            <dl className="mt-3 grid gap-x-8 gap-y-1 font-mono text-[0.72rem] text-ink-soft sm:grid-cols-2">
              <div><dt>Category</dt><dd className="text-ink">{capsule.typedData.message.category}</dd></div>
              <div><dt>Budget (DemoUSD)</dt><dd className="text-ink">{(Number(budgetEdit ? Number(capsule.typedData.message.budgetCents) * 10 : Number(capsule.typedData.message.budgetCents)) / 100).toLocaleString("en-US")}</dd></div>
              <div><dt>Valid until</dt><dd className="text-ink">{new Date(Number(capsule.typedData.message.expiresAt) * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</dd></div>
              {"perTxCapCents" in capsule.typedData.message && Number(capsule.typedData.message.perTxCapCents) > 0 && (
                <div><dt>Per-purchase cap</dt><dd className="text-ink">{(Number(capsule.typedData.message.perTxCapCents) / 100).toLocaleString("en-US")} DemoUSD</dd></div>
              )}
              {"agentWallet" in capsule.typedData.message && (
                <div><dt>Agent wallet</dt><dd className="text-ink">{short(String(capsule.typedData.message.agentWallet))}</dd></div>
              )}
              {"verifyingContract" in capsule.typedData.domain && capsule.typedData.domain.verifyingContract && (
                <div><dt>Verifying contract</dt><dd className="text-ink">{short(String(capsule.typedData.domain.verifyingContract))}</dd></div>
              )}
            </dl>
            <button type="button" onClick={() => setBudgetEdit((v) => !v)} className="mt-3 border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
              {budgetEdit ? "Undo" : "Try raising the budget ×10"}
            </button>
          </>
        )}
      </section>

      {guardian && (
        <section className="sketch-card sketch-card-sm bg-paper-raised p-5" aria-label="Guardian attestation identity">
          <h2 className="font-display text-lg font-semibold text-ink">Guardian attestation identity</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Independent Guardian public key configured to countersign PurchaseIntents before escrow execution.
          </p>
          <p
            role="status"
            className={`mt-3 border-2 px-3 py-2 text-sm ${
              guardian.mismatchReason
                ? "border-blocked text-blocked"
                : guardian.matchesOnChain === true
                  ? "border-verified text-verified"
                  : guardian.configured
                    ? "border-line text-ink"
                    : "border-blocked text-blocked"
            }`}
          >
            {guardian.mismatchReason
              ? `✗ ${guardian.mismatchReason}`
              : guardian.matchesOnChain === true
                ? `✓ Configured Guardian key matches on-chain ProofPayEscrow.guardianSigner().`
                : guardian.configured
                  ? `Dedicated Guardian key configured (${guardian.publicAddress}). Contract alignment unverified (RPC unavailable).`
                  : `✗ ${guardian.error ?? "Guardian signing key is not configured."}`}
          </p>
          <dl className="mt-3 grid gap-x-8 gap-y-1 font-mono text-[0.72rem] text-ink-soft sm:grid-cols-2">
            <div><dt>Configured Guardian address</dt><dd className="text-ink break-all">{guardian.publicAddress ?? "Unconfigured"}</dd></div>
            <div><dt>Contract registered guardianSigner()</dt><dd className="text-ink break-all">{guardian.onChainAddress ?? "Unavailable"}</dd></div>
            {guardian.attestationSigner && (
              <div><dt>Order attestation signer</dt><dd className="text-ink break-all">{guardian.attestationSigner}</dd></div>
            )}
          </dl>
        </section>
      )}

      <section className="sketch-card sketch-card-sm bg-paper-raised p-5" aria-label="Public chain">
        <h2 className="font-display text-lg font-semibold text-ink">Is it written on a public blockchain?</h2>
        {!last ? (
          <p className="mt-1 text-sm text-ink-soft">Not anchored yet. Until it is, the newest fingerprint is only stored by our server. Either side of the order can anchor it from their dashboard.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-soft">Base Sepolia (a test network). Your browser asks a public node for the transaction itself and compares what is written there with the record above.</p>
            <p role="status" className={`mt-3 border-2 px-3 py-2 text-sm ${!chain || "pending" in chain ? "border-line text-ink-soft" : "error" in chain ? "border-review text-ink" : chain.ok && !tampered ? "border-verified text-verified" : "border-blocked text-blocked"}`}>
              {!chain || "pending" in chain
                ? "Reading the transaction from the network…"
                : "error" in chain
                  ? chain.error
                  : chain.ok && !tampered
                    ? `✓ Written in block ${chain.block}. The anchor matches this record.`
                    : `✗ ${tampered && chain.ok ? "The copy you are experimenting with does not match what is on-chain." : chain.reason}`}
            </p>
            <p className="mt-2 font-mono text-[0.7rem] break-all text-ink-soft">
              tx {last.tx} ·{" "}
              <a href={txUrl(last.tx)} target="_blank" rel="noreferrer" className="underline">
                open on BaseScan
              </a>
            </p>
            <p className="mt-2 text-[0.7rem] text-ink-soft">This proves the record existed, unchanged, at that block. It does not prove the work was good.</p>
          </>
        )}
      </section>
    </>
  );
}
