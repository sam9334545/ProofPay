"use client";

import { useState, type FormEvent } from "react";
import { EMPTY, ListingCard, SearchControls, useSearch, type Filters } from "@/components/search-controls";
import { CURRENCY, categoryLabel, isLive, money, remaining, type Agent, type Category } from "@/lib/agents";
import { api, amountText } from "@/lib/market-client";
import type { Order, Service } from "@/lib/market";
import type { Negotiation } from "@/lib/negotiate";

const field =
  "mt-1.5 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

function BuyFlow({ service, agents, onClose, onSent, onOrder }: { service: Service; agents: Agent[]; onClose: () => void; onSent: (o: Order) => void; onOrder: (o: Order) => void }) {
  const live = agents.filter((a) => isLive(a));
  const matching = live.find((a) => a.category === service.category && a.capsule) ?? live.find((a) => a.category === service.category);
  const [agentId, setAgentId] = useState((matching ?? live[0])?.id ?? "");
  const [amount, setAmount] = useState(String(service.price));
  const [task, setTask] = useState(service.title);
  const [format, setFormat] = useState<"any" | "csv" | "json" | "txt">("any");
  const [minChars, setMinChars] = useState("0");
  const [notes, setNotes] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [neg, setNeg] = useState<Negotiation | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [talk, setTalk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (live.length === 0) {
    return (
      <div className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <p className="text-sm text-ink">You need an agent before you can buy. Create one with the Guardian on the left, or with “+ New agent”.</p>
        <button type="button" onClick={onClose} className="mt-3 text-sm text-ink-soft underline">
          Close
        </button>
      </div>
    );
  }

  const check = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<Order>("/api/market/orders", { body: { agentId, serviceId: service.id, amount: Number(amount), task, criteria: { format, minChars: Number(minChars) || 0, notes } } });
    setBusy(false);
    if (r.ok) {
      setOrder(r.data);
      onOrder(r.data);
    } else setError(r.error);
  };

  const negotiate = async () => {
    setBusy(true);
    setError("");
    const r = await api<Negotiation>("/api/market/negotiations", { body: { agentId, task } });
    setBusy(false);
    if (r.ok) setNeg(r.data);
    else setError(r.error);
  };

  const answer = async () => {
    if (!neg) return;
    setBusy(true);
    setError("");
    const r = await api<Negotiation>(`/api/market/negotiations/${neg.id}`, { body: { action: "answer", answers: replies } });
    setBusy(false);
    if (r.ok) setNeg(r.data);
    else setError(r.error);
  };

  const showTalk = async () => {
    if (!neg) return;
    setTalk(true);
    const r = await api<Negotiation>(`/api/market/negotiations/${neg.id}`, { body: { action: "narrate" } });
    if (r.ok) setNeg(r.data);
  };

  const orderDeal = async () => {
    if (!neg?.chosen) return;
    setBusy(true);
    setError("");
    const r = await api<Order>("/api/market/orders", { body: { agentId, serviceId: neg.chosen.serviceId, negotiationId: neg.id, task, criteria: { format, minChars: Number(minChars) || 0, notes } } });
    setBusy(false);
    if (r.ok) {
      setOrder(r.data);
      onOrder(r.data);
    } else setError(r.error);
  };

  const lock = async () => {
    if (!order) return;
    setBusy(true);
    setError("");
    const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action: "fund", confirm: order.verdict.decision === "REVIEW" } });
    setBusy(false);
    if (r.ok) onSent(r.data);
    else {
      setError(r.error);
      onOrder(order);
    }
  };

  const cancel = async () => {
    if (order) {
      const r = await api<Order>(`/api/market/orders/${order.id}`, { body: { action: "cancel" } });
      if (r.ok) onOrder(r.data);
    }
    onClose();
  };

  if (order) {
    const blocked = order.status === "BLOCKED";
    const agent = agents.find((a) => a.id === order.agentId);
    return (
      <div className={`sketch-card sketch-card-sm bg-paper-raised p-5 ${blocked ? "!shadow-[5px_5px_0_0_var(--blocked)]" : ""}`}>
        <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Guardian check</p>
        <h3 className={`mt-1 font-display text-2xl font-semibold tracking-[-0.03em] ${blocked ? "text-blocked" : "text-verified"}`}>{blocked ? "Blocked" : order.verdict.decision === "REVIEW" ? "Needs your approval" : "Approved"}</h3>
        <p className="mt-1 text-sm text-ink">
          {agent?.name} buying “{service.title}” from {service.vendorName} for {amountText(order.amount)}.
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {order.verdict.checks.map((c) => (
            <li key={c.id} className="flex gap-2">
              <span className={c.ok ? "text-verified" : "text-blocked"} aria-hidden="true">
                {c.ok ? "✓" : "✗"}
              </span>
              <span className="text-ink">{c.label}</span>
            </li>
          ))}
        </ul>
        {!blocked && order.verdict.decision === "REVIEW" && <p className="mt-3 border-2 border-review px-3 py-2 text-sm text-ink">{order.verdict.reasons.join(" ")}</p>}
        {order.verdict.aiAdvisory && (
          <p className="mt-3 border-2 border-line bg-paper px-3 py-2 text-xs text-ink">
            <span className="mr-2 border border-ink px-1.5 py-0.5 font-mono text-[0.65rem] uppercase">
              AI Advisory · {order.verdict.aiAdvisory.drift} ({order.verdict.aiAdvisory.source})
            </span>
            {order.verdict.aiAdvisory.why} <span className="text-ink-soft">(AI advises; code decides.)</span>
          </p>
        )}
        {order.intent && (
          <p className="mt-2 font-mono text-[0.68rem] text-ink-soft">
            Signed PurchaseIntent ({order.intent.agentWallet.slice(0, 10)}…) · Guardian Attestation ✓
          </p>
        )}
        {order.verdict.advisories?.map((t) => (
          <p key={t} className="mt-3 border-2 border-review px-3 py-2 text-sm text-ink">
            <span className="font-mono text-[0.7rem] uppercase">Heads up · </span>
            {t}
          </p>
        ))}
        {blocked ? (
          <>
            <p className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">{order.verdict.reasons.join(" ")}</p>
            <p className="mt-2 text-xs text-ink-soft">No money moved, and the vendor was never told. This stays in your Orders list as a record.</p>
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={() => setOrder(null)} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-authority">
                Change something
              </button>
              <button type="button" onClick={onClose} className="px-3 text-sm text-ink-soft underline">
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-3 text-sm text-ink-soft">Next: you lock {amountText(order.amount)} in escrow. It only leaves escrow when you release it after the work is delivered.</p>
            {error && (
              <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">
                {error}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" disabled={busy} onClick={lock} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                {busy ? "Locking…" : `${order.verdict.decision === "REVIEW" ? "Approve, lock" : "Lock"} ${amountText(order.amount)} and send`}
              </button>
              <button type="button" onClick={cancel} className="px-3 text-sm text-ink-soft underline">
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const selected = agents.find((a) => a.id === agentId);
  return (
    <form onSubmit={check} className="sketch-card sketch-card-sm bg-paper-raised p-5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-display text-lg font-semibold text-ink">Buy from {service.vendorName}</h3>
        <button type="button" onClick={onClose} className="text-sm text-ink-soft underline">
          Close
        </button>
      </div>
      <p className="mt-1 text-sm text-ink-soft">
        {service.title} · from {amountText(service.price)} · {categoryLabel(service.category)}
      </p>
      <label className="mt-4 block text-sm font-medium text-ink">
        Which agent is buying?
        <select className={field} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
          {live.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {categoryLabel(a.category)} · {money(remaining(agents, a))} {CURRENCY} left{a.capsule ? "" : " · needs signing"}
            </option>
          ))}
        </select>
      </label>
      {selected && !selected.capsule && (
        <p className="mt-2 text-xs text-review">This agent&apos;s limits are not signed yet, so it cannot buy. Sign them first in the My agents tab.</p>
      )}
      {selected && selected.category !== service.category && (
        <p className="mt-2 text-xs text-review">This agent is for {categoryLabel(selected.category)}, so the Guardian will probably block this. Try it to see why.</p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          Offer ({CURRENCY})
          <input className={field} type="number" min={1} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-ink">
          Expected file type
          <select className={field} value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
            <option value="any">Any</option>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
            <option value="txt">Plain text</option>
          </select>
        </label>
      </div>
      <label className="mt-4 block text-sm font-medium text-ink">
        What exactly do you need?
        <input className={field} value={task} onChange={(e) => setTask(e.target.value)} maxLength={200} required />
      </label>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          Minimum length (characters)
          <input className={field} type="number" min={0} value={minChars} onChange={(e) => setMinChars(e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-ink">
          Note for the vendor <span className="font-normal text-ink-soft">(optional)</span>
          <input className={field} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
        </label>
      </div>
      {service.negotiable && (
        <div className="mt-5 border-2 border-dashed border-ink p-4">
          <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Negotiate</p>
          {!neg ? (
            <>
              <p className="mt-1 text-sm text-ink">Your agent can bargain with the best three matching vendors, inside its budget, and come back with the best deal.</p>
              <button type="button" disabled={busy || !agentId} onClick={negotiate} className="mt-3 border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper shadow-[3px_3px_0_0_var(--verified)] hover:bg-verified disabled:opacity-50">
                {busy ? "Negotiating…" : "Let my agent negotiate"}
              </button>
            </>
          ) : (
            <div className="mt-2 text-sm text-ink">
              <p className="font-medium">{neg.status === "AGREED" ? `Deal: ${amountText(neg.chosen!.price)}` : neg.status === "ESCALATED" ? "Waiting for a vendor to approve" : neg.status === "QUESTIONS" ? "Your agent needs a little more detail" : "No deal"}</p>
              {neg.why && <p className="mt-1 text-ink-soft">{neg.why}</p>}
              {neg.status === "QUESTIONS" && neg.questions && (
                <div className="mt-3 space-y-3">
                  {neg.questions.map((q) => (
                    <label key={q.key} className="block text-sm font-medium text-ink">
                      {q.text}
                      <input className={field} value={replies[q.key] ?? ""} onChange={(e) => setReplies((r) => ({ ...r, [q.key]: e.target.value }))} maxLength={200} />
                    </label>
                  ))}
                  <button type="button" disabled={busy || neg.questions.some((q) => !(replies[q.key] ?? "").trim())} onClick={answer} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper shadow-[3px_3px_0_0_var(--verified)] hover:bg-verified disabled:opacity-50">
                    {busy ? "Negotiating…" : "Send answers and negotiate"}
                  </button>
                </div>
              )}
              <ul className="mt-2 space-y-1">
                {neg.threads.map((t) => (
                  <li key={t.serviceId} className="text-ink-soft">
                    {t.vendorName}: asked {amountText(t.ask)}, {t.state === "AGREED" ? `agreed ${amountText(t.price!)}` : t.state === "ESCALATED" ? "held for the vendor" : "no deal"} · {t.rounds.length} messages
                  </li>
                ))}
              </ul>
              {neg.threads.length > 0 && (
                <div className="mt-2">
                  {!talk ? (
                    <button type="button" onClick={showTalk} className="text-sm text-ink-soft underline">
                      See what the agents said
                    </button>
                  ) : (
                    <ul className="mt-1 space-y-2 border-l-2 border-line pl-3 text-sm">
                      {neg.threads.map((t) => (
                        <li key={t.serviceId}>
                          <span className="font-mono text-[0.7rem] text-ink-soft uppercase">{t.vendorName}</span>
                          {t.rounds.map((r, i) => (
                            <p key={i} className={r.from === "buyer" ? "text-ink" : "text-ink-soft"}>
                              {r.say ?? `${r.from === "buyer" ? neg.agentName : t.vendorName}: ${amountText(r.price)} · ${r.note}`}
                            </p>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {neg.warnings?.map((w) => (
                <p key={w} className="mt-2 border-2 border-review px-3 py-2">
                  <span className="font-mono text-[0.7rem] uppercase">Heads up · </span>
                  {w}
                </p>
              ))}
              <div className="mt-3 flex flex-wrap gap-3">
                {neg.status === "AGREED" && (
                  <button type="button" disabled={busy} onClick={orderDeal} className="border-2 border-ink bg-verified px-4 py-2.5 text-sm font-medium text-paper disabled:opacity-50">
                    {busy ? "Checking…" : `Order at ${amountText(neg.chosen!.price)}`}
                  </button>
                )}
                <button type="button" onClick={() => setNeg(null)} className="text-sm text-ink-soft underline">
                  Start over
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-5 w-full border-2 border-ink bg-ink px-5 py-3 text-sm font-medium text-paper hover:bg-authority disabled:opacity-50">
        {busy ? "Checking…" : "Check with the Guardian"}
      </button>
    </form>
  );
}

export function Marketplace({ agents, onSent, onOrder }: { services?: Service[]; agents: Agent[]; onSent: (o: Order) => void; onOrder: (o: Order) => void }) {
  const [f, setF] = useState<Filters>(EMPTY);
  const [buying, setBuying] = useState<Service | null>(null);
  const { out, error } = useSearch(f);

  return (
    <div className="space-y-5">
      <p className="max-w-xl text-sm text-ink-soft">Vendors list what they sell. Your agent buys only inside its limits, and the Guardian checks every purchase before any money moves.</p>
      <SearchControls value={f} onChange={setF} count={out?.total} />

      {buying && (
        <BuyFlow
          key={buying.id}
          service={buying}
          agents={agents}
          onClose={() => setBuying(null)}
          onSent={(o) => {
            setBuying(null);
            onSent(o);
          }}
          onOrder={onOrder}
        />
      )}

      {error && <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">{error}</p>}
      {out && out.results.length === 0 ? (
        <div className="border-2 border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-soft">
          <p>No services match. Try fewer words or clear the filters.</p>
          {out.related.length > 0 && (
            <p className="mt-2">
              Browse:{" "}
              {out.related.map((c) => (
                <button key={c} type="button" onClick={() => setF({ ...EMPTY, category: c })} className="mx-1 underline">
                  {categoryLabel(c as Category)}
                </button>
              ))}
            </p>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {out?.results.map((h) => (
            <ListingCard
              key={h.service.id}
              hit={h}
              action={
                <button type="button" onClick={() => setBuying(h.service)} className="border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-authority">
                  Buy
                </button>
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}
