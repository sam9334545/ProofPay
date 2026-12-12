"use client";

import { useState, type FormEvent } from "react";
import { ago, api } from "@/lib/market-client";
import type { Order } from "@/lib/market";

const ALLOWED_STATUSES = new Set(["PENDING", "ACCEPTED", "SUBMITTED", "REJECTED", "DISPUTED", "RELEASED", "SPLIT_SETTLED"]);

/** Shared buyer-vendor message thread on funded/active orders. Message SHA-256 hashes are recorded in the Black Box ledger. */
export function OrderThread({
  order,
  who,
  now,
  onSent,
}: {
  order: Order;
  who: "owner" | "vendor";
  now: number;
  onSent: (updated: Order) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!ALLOWED_STATUSES.has(order.status)) return null;
  const messages = order.messages ?? [];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action: "message", text: trimmed } });
    setBusy(false);
    if (r.ok) {
      setText("");
      onSent(r.data);
    } else {
      setError(r.error);
    }
  };

  return (
    <section aria-label="Order messages" className="border-2 border-line-strong bg-paper p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">
          Messages with {who === "owner" ? order.vendorName : order.ownerOrg} ({messages.length})
        </h3>
        <span className="font-mono text-[0.65rem] text-ink-soft">Private to both sides · SHA-256 logged</span>
      </div>

      {messages.length > 0 && (
        <ul className="mt-2 max-h-48 space-y-2 overflow-auto">
          {messages.map((m) => {
            const mine = m.sender === who;
            return (
              <li
                key={m.id}
                className={`border px-2.5 py-2 text-xs ${mine ? "border-verified bg-[#e3f4ec]" : "border-line bg-paper-raised"}`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[0.65rem] text-ink-soft">
                  <strong className="text-ink uppercase">{mine ? "You" : m.sender === "owner" ? "Buyer" : "Vendor"}</strong>
                  <span>{ago(m.at, now)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-ink">{m.text}</p>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={send} className="mt-2.5 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={600}
          aria-label="Message on this order"
          placeholder={who === "owner" ? "Clarify requirements or ask the vendor a question…" : "Ask for clarification or share an update…"}
          className="min-w-0 flex-1 border-2 border-ink bg-paper-raised px-2.5 py-1.5 text-xs text-ink"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority disabled:opacity-40"
        >
          {busy ? "Sending…" : "Send"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-blocked">
          {error}
        </p>
      )}
    </section>
  );
}
