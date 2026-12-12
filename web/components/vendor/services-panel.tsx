"use client";

import { useEffect, useState, type FormEvent } from "react";
import { money } from "@/lib/agents";
import { NORMAL_RULES, sellerStance, type SellerRules } from "@/lib/seller-agent";
import { CATEGORIES, categoryLabel, type Category } from "@/lib/agents";
import { api, amountText } from "@/lib/market-client";
import type { Service } from "@/lib/market";
import type { CatStats } from "@/lib/insights";

const field =
  "mt-1.5 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

function Form({ initial, defaultCategory, onSaved, onClose }: { initial?: Service; defaultCategory: Category; onSaved: (s: Service) => void; onClose: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState<Category>(initial?.category ?? defaultCategory);
  const [price, setPrice] = useState(initial ? String(initial.price) : "");
  const [turnaroundHours, setTurnaround] = useState(initial?.turnaroundHours ?? 24);
  const [agentBacked, setAgentBacked] = useState(initial?.agentBacked === true);
  const [floor, setFloor] = useState(initial?.floorPrice !== undefined ? String(initial.floorPrice) : "");
  const [auto, setAuto] = useState(initial?.autoNegotiate !== false);
  const [rules, setRules] = useState<SellerRules>(initial?.agent ?? NORMAL_RULES);
  const [questions, setQuestions] = useState((initial?.questions ?? []).join("\n"));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<CatStats | null>(null);

  // Show what this category costs while the seller is choosing a price.
  useEffect(() => {
    let live = true;
    void api<{ focusStats: CatStats }>(`/api/market/insights?category=${category}`).then((r) => live && r.ok && setMarket(r.data.focusStats));
    return () => {
      live = false;
    };
  }, [category]);

  const reference = market?.paid?.median ?? (market?.listed && market.listed.count >= 2 ? market.listed.median : null);
  const suggested = reference ? (reference >= 200 ? Math.round(reference / 10) * 10 : Math.round(reference)) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<Service>("/api/market/services", { body: { id: initial?.id, title, description, category, price: Number(price), turnaroundHours, active: initial?.active ?? true, agentBacked, floorPrice: floor === "" ? null : Number(floor), autoNegotiate: auto, agent: rules, questions: questions.split("\n").map((q) => q.trim()).filter(Boolean).slice(0, 2) } });
    setBusy(false);
    if (r.ok) {
      onSaved(r.data);
      onClose();
    } else setError(r.error);
  };

  return (
    <form data-guide="service-form" onSubmit={submit} className="sketch-card sketch-card-sm bg-paper-raised p-5">
      <h3 className="font-display text-lg font-semibold text-ink">{initial ? "Edit service" : "Add a service"}</h3>
      <label className="mt-4 block text-sm font-medium text-ink">
        What do you sell?
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Clean and deduplicate a CSV" maxLength={60} required />
      </label>
      <label className="mt-4 block text-sm font-medium text-ink">
        Short description
        <input className={field} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What the buyer gets" maxLength={300} />
      </label>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium text-ink">
          Category
          <select className={field} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Price (DemoINR)
          <input className={field} type="number" min={1} step="any" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="800" required />
        </label>
        <label className="block text-sm font-medium text-ink">
          Lowest price you will take <span className="font-normal text-ink-soft">(private, optional)</span>
          <input className={field} type="number" min={1} step="any" value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="Leave empty to keep a fixed price" />
          <span className="mt-1 block text-xs font-normal text-ink-soft">Buyers&apos; agents may negotiate down to this and never below it. Buyers never see this number.</span>
        </label>
        {floor !== "" && (
          <label className="flex items-start gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-1" />
            <span>Let my agent accept deals at or above my lowest price. Untick to approve each one yourself.</span>
          </label>
        )}
        {floor !== "" && (
          <fieldset className="border-2 border-verified bg-[#e3f4ec] p-3 sm:col-span-2">
            <legend className="bg-paper-raised px-2 text-sm font-semibold text-ink">My selling agent: how is business today?</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-sm text-ink">
                Stock
                <select className={field} value={rules.stock} onChange={(e) => setRules({ ...rules, stock: e.target.value as SellerRules["stock"] })}>
                  <option value="high">Plenty, I want to sell</option>
                  <option value="normal">Normal</option>
                  <option value="low">Very little left</option>
                </select>
              </label>
              <label className="block text-sm text-ink">
                Work load
                <select className={field} value={rules.busy} onChange={(e) => setRules({ ...rules, busy: e.target.value as SellerRules["busy"] })}>
                  <option value="free">Free, send me work</option>
                  <option value="normal">Normal</option>
                  <option value="busy">Very busy</option>
                </select>
              </label>
              <label className="block text-sm text-ink">
                Extra off from this many pieces
                <input className={field} type="number" min={0} max={1000} value={rules.bulkFrom} onChange={(e) => setRules({ ...rules, bulkFrom: Number(e.target.value) })} />
              </label>
            </div>
            <label className="mt-3 block text-sm text-ink">
              When a paid order arrives
              <select className={field} value={rules.orders ?? "auto"} onChange={(e) => setRules({ ...rules, orders: e.target.value as "auto" | "manual" })}>
                <option value="auto">My agent accepts it if I am free, and says no if I am very busy</option>
                <option value="manual">I accept or reject each order myself</option>
              </select>
            </label>
            {Number(price) > 0 && Number(floor) > 0 && Number(floor) <= Number(price) && (
              <p className="mt-2 text-sm text-ink">
                Today your agent will go down to <strong>₹{money(sellerStance(Number(price), Number(floor), rules, 1).floor)}</strong> for one piece
                {rules.bulkFrom > 0 && <> and ₹{money(sellerStance(Number(price), Number(floor), rules, rules.bulkFrom).floor)} each for {rules.bulkFrom} or more</>}. Never below your lowest price.
              </p>
            )}
          </fieldset>
        )}
        <label className="block text-sm font-medium text-ink sm:col-span-2">
          What do you need to know before you quote? <span className="font-normal text-ink-soft">(optional, up to 2, one per line)</span>
          <textarea className={field} rows={2} value={questions} onChange={(e) => setQuestions(e.target.value)} placeholder={"About how many rows is the file?\nWhich columns matter most?"} maxLength={220} />
          <span className="mt-1 block text-xs font-normal text-ink-soft">A buyer&apos;s agent asks its owner these only if you are on its shortlist, and only once.</span>
        </label>
        <label className="block text-sm font-medium text-ink">
          Delivery time
          <select className={field} value={turnaroundHours} onChange={(e) => setTurnaround(Number(e.target.value))}>
            {[1, 6, 12, 24, 48, 72, 168].map((h) => (
              <option key={h} value={h}>
                {h < 24 ? `${h} hour${h > 1 ? "s" : ""}` : `${h / 24} day${h > 24 ? "s" : ""}`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm text-ink sm:col-span-3">
          <input type="checkbox" checked={agentBacked} onChange={(e) => setAgentBacked(e.target.checked)} className="mt-1" />
          <span>Mark this listing as <strong>Agent-backed</strong> (fulfilled via external seller agent API <code className="font-mono text-xs">/api/agent/seller/*</code>).</span>
        </label>
      </div>
      {market && (
        <div className="mt-3 border-2 border-dashed border-line-strong p-3 text-sm" aria-live="polite">
          <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Market for {market.label}</p>
          <p className="mt-1 text-ink">
            {market.paid ? <>Buyers paid <strong>{amountText(market.paid.median)}</strong> typically ({market.paid.min} to {market.paid.max}). </> : "No paid jobs yet. "}
            {market.listed ? <>{market.listings} listing{market.listings === 1 ? "" : "s"} sell from {market.listed.min} to {market.listed.max}.</> : "Nobody sells this yet."}
          </p>
          {price && reference && Number(price) > 0 && (
            <p className={`mt-1 ${Math.abs((Number(price) - reference) / reference) > 0.25 ? "text-review" : "text-verified"}`}>
              {Number(price) > reference * 1.15 ? `Your price is ${Math.round(((Number(price) - reference) / reference) * 100)}% above the market.` : Number(price) < reference * 0.75 ? `Your price is ${Math.round(((reference - Number(price)) / reference) * 100)}% below the market.` : "Your price is in line with the market."}
            </p>
          )}
          {suggested && (
            <button type="button" onClick={() => setPrice(String(suggested))} className="mt-2 border-2 border-ink bg-paper-raised px-3 py-1 text-xs font-medium text-ink hover:bg-ink hover:text-paper">
              Use {amountText(suggested)}
            </button>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-ink-soft">The category is what you say it is for now. Later it would be checked in a registry.</p>
      {error && (
        <p role="alert" className="mt-3 border-2 border-blocked px-3 py-2 text-sm text-blocked">
          {error}
        </p>
      )}
      <div className="mt-5 flex gap-3">
        <button type="submit" disabled={busy} className="border-2 border-ink bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-authority disabled:opacity-50">
          {busy ? "Saving…" : "Save service"}
        </button>
        <button type="button" onClick={onClose} className="px-3 text-sm text-ink-soft underline">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ServicesPanel({ services, defaultCategory, onSaved, startOpen }: { services: Service[]; defaultCategory: Category; onSaved: (s: Service) => void; startOpen?: boolean }) {
  const [editing, setEditing] = useState<Service | "new" | null>(startOpen ? "new" : null);
  const [tokOpen, setTokOpen] = useState(false);
  const [tokMeta, setTokMeta] = useState<{ active: boolean; prefix?: string } | null>(null);
  const [mintedTok, setMintedTok] = useState("");
  const [tokBusy, setTokBusy] = useState(false);

  useEffect(() => {
    if (!tokOpen) return;
    void api<{ active: boolean; prefix?: string }>("/api/market/vendor/token").then((r) => r.ok && setTokMeta(r.data));
  }, [tokOpen]);

  const mintSellerTok = async () => {
    setTokBusy(true);
    const r = await api<{ token: string; prefix: string }>("/api/market/vendor/token", { body: { label: "seller-agent" } });
    setTokBusy(false);
    if (r.ok) {
      setMintedTok(r.data.token);
      setTokMeta({ active: true, prefix: r.data.prefix });
    }
  };

  const revokeSellerTok = async () => {
    setTokBusy(true);
    const r = await api("/api/market/vendor/token", { method: "DELETE" });
    setTokBusy(false);
    if (r.ok) {
      setMintedTok("");
      setTokMeta({ active: false });
    }
  };

  const toggle = async (s: Service) => {
    const r = await api<Service>("/api/market/services", { body: { ...s, active: !s.active } });
    if (r.ok) onSaved(r.data);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-soft">Owners see your open services in the marketplace and can send you requests. Pause a service any time.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTokOpen((v) => !v)} className="border-2 border-ink bg-paper-raised px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-paper">
            {tokOpen ? "Hide Seller Agent API" : "Seller Agent API"}
          </button>
          <button type="button" onClick={() => setEditing("new")} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-authority">
            + Add service
          </button>
        </div>
      </div>

      {tokOpen && (
        <div className="sketch-card sketch-card-sm bg-paper-raised p-4 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono uppercase text-ink">External Seller Agent API Key (<code className="lowercase">pp_vnd_…</code>)</span>
            <span className="font-mono text-ink-soft">{tokMeta?.active ? `Active (${tokMeta.prefix}…)` : "No active key"}</span>
          </div>
          <p className="text-ink-soft">Lets an automated seller bot accept and deliver orders via <code className="font-mono">/api/agent/seller/orders</code> or <code className="font-mono">ProofPayAgentClient</code>.</p>
          {mintedTok && (
            <p className="border border-verified bg-[#e3f4ec] p-2 font-mono break-all text-ink">
              Copy now (shown once): <strong>{mintedTok}</strong>
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={tokBusy} onClick={() => void mintSellerTok()} className="border-2 border-ink bg-ink px-3 py-1.5 font-medium text-paper disabled:opacity-50">
              {tokMeta?.active ? "Rotate seller key" : "Mint seller key"}
            </button>
            {tokMeta?.active && (
              <button type="button" disabled={tokBusy} onClick={() => void revokeSellerTok()} className="border-2 border-blocked px-3 py-1.5 font-medium text-blocked disabled:opacity-50">
                Revoke
              </button>
            )}
          </div>
        </div>
      )}

      {editing && <Form key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} defaultCategory={defaultCategory} onSaved={onSaved} onClose={() => setEditing(null)} />}

      {services.length === 0 && !editing ? (
        <p className="border-2 border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-soft">
          You have not listed anything yet. Add your first service so owners can find you.
        </p>
      ) : (
        <ul className="space-y-4">
          {services.map((s) => (
            <li key={s.id} className={`sketch-card sketch-card-sm bg-paper-raised p-4 sm:p-5 ${s.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-semibold text-ink">
                    {s.title}
                    {s.agentBacked && <span className="ml-2 border border-ink bg-[#e3f4ec] px-1.5 py-0.5 font-mono text-[0.65rem] uppercase">AGENT-BACKED</span>}
                  </p>
                  {s.description && <p className="mt-1 text-sm text-ink-soft">{s.description}</p>}
                  <p className="mt-2 font-mono text-[0.72rem] text-ink-soft">
                    {categoryLabel(s.category)} · from {amountText(s.price)} · {s.turnaroundHours}h delivery · {s.active ? "Open" : "Paused"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditing(s)} className="border-2 border-ink px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper">
                    Edit
                  </button>
                  <button type="button" onClick={() => void toggle(s)} className="border-2 border-line-strong px-3 py-1.5 text-xs font-medium text-ink-soft hover:border-ink">
                    {s.active ? "Pause" : "Open"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
