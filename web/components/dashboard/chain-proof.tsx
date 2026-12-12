"use client";

import { useEffect, useState } from "react";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { EventRec, Order } from "@/lib/market";

type Detail = { order: Order; events: EventRec[]; chainOk: boolean; head: { hash: string | null; count: number } };

const words = (type: string) => type.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The whole record as a file, to attach to a complaint or hand to an accountant. */
function download(d: Detail) {
  const o = d.order;
  const file = {
    note: "ProofPay proof record. Each step holds the hash of the step before it.",
    order: { id: o.id, buyer: o.ownerOrg, seller: o.vendorName, item: o.task, amount: o.amount, status: o.status, createdAt: new Date(o.createdAt).toISOString() },
    chainMatches: d.chainOk,
    latestHash: d.head.hash,
    steps: d.events.map((e) => ({ ...e, at: new Date(e.at).toISOString(), atMs: e.at })),
    blockchain: o.anchors?.map((a) => a.tx) ?? [],
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `proof-${o.id}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function Hash({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex gap-2 text-[0.7rem]">
      <span className="w-24 shrink-0 text-ink-soft">{label}</span>
      <code className="min-w-0 break-all font-mono text-ink">{value}</code>
    </p>
  );
}

/** The record behind an order: every step carries a fingerprint of the step before it. */
export function ChainProof({ orders }: { orders: Order[] }) {
  const list = [...orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  const [picked, setPicked] = useState("");
  const id = picked || list[0]?.id || "";
  const [detail, setDetail] = useState<Detail | null>(null);
  const status = list.find((o) => o.id === id)?.status;

  useEffect(() => {
    if (!id) return;
    let live = true;
    void api<Detail>(`/api/market/orders/${id}`).then((r) => {
      if (live && r.ok) setDetail(r.data);
    });
    return () => {
      live = false;
    };
  }, [id, status]);

  if (!list.length) return <p className="border-2 border-dashed border-line-strong p-8 text-center text-sm text-ink-soft">No orders yet. The proof record starts with your first order.</p>;
  const d = detail?.order.id === id ? detail : null;

  return (
    <section aria-label="Proof record" className="space-y-4">
      <div className="border-2 border-ink bg-paper-raised p-4">
        <h2 className="font-display text-xl font-semibold text-ink">Proof record</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Every step is turned into a fingerprint, called a hash. Each step also stores the hash of the step before it, so they form a chain. Change one old entry and every hash after it stops matching.
        </p>
        <select aria-label="Choose an order" className="mt-3 w-full border-2 border-ink bg-paper px-3 py-2 text-sm text-ink" value={id} onChange={(e) => setPicked(e.target.value)}>
          {list.map((o) => (
            <option key={o.id} value={o.id}>
              {o.task} · {o.vendorName.replace("[DEMO] ", "")} · ₹{money(o.amount)} · {o.status.toLowerCase()}
            </option>
          ))}
        </select>
      </div>

      {!d && <p className="text-sm text-ink-soft">Checking the record…</p>}
      {d && (
        <>
          <p className={`border-2 p-3 text-sm font-semibold ${d.chainOk ? "border-verified bg-[#e3f4ec] text-ink" : "border-blocked text-blocked"}`}>
            {d.chainOk ? `✓ Chain checked: all ${d.events.length} steps match` : "✕ The record does not match. Something was changed."}
          </p>
          <button type="button" onClick={() => download(d)} className="border-2 border-ink bg-paper-raised px-4 py-2.5 text-sm font-semibold text-ink hover:bg-ink hover:text-paper">
            ⬇ Download proof for a complaint
          </button>
          <ol className="space-y-0">
            {d.events.map((e, i) => (
              <li key={e.seq}>
                {i > 0 && <span aria-hidden="true" className="ml-8 block h-5 w-0.5 bg-ink" />}
                <div className="border-2 border-ink bg-paper-raised p-3">
                  <p className="text-sm font-semibold text-ink">
                    {i + 1}. {words(e.type)} <span className="font-normal text-ink-soft">· by {e.actor} · {new Date(e.at).toLocaleTimeString()}</span>
                  </p>
                  <div className="mt-2 space-y-1">
                    <Hash label="Previous hash" value={e.prevHash} />
                    <Hash label="This hash" value={e.hash} />
                    {typeof e.payload.transcript === "string" && <Hash label="Negotiation" value={e.payload.transcript} />}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <div className="space-y-1 border-2 border-ink bg-paper-raised p-4">
            <p className="text-sm font-semibold text-ink">Chain head</p>
            <Hash label="Latest hash" value={d.head.hash ?? "none"} />
            <p className="pt-2 text-sm font-semibold text-ink">Blockchain (Base Sepolia test network)</p>
            {d.order.anchors?.length ? (
              d.order.anchors.map((a) => (
                <p key={a.tx} className="text-xs text-ink">
                  <a className="underline" href={`https://sepolia.basescan.org/tx/${a.tx}`} target="_blank" rel="noreferrer">
                    Saved on the blockchain: {a.tx.slice(0, 18)}…
                  </a>
                </p>
              ))
            ) : (
              <p className="text-xs text-ink-soft">{d.order.anchorStatus?.state === "PENDING" ? "Waiting to be saved on the blockchain." : "Not saved on the blockchain yet."}</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
