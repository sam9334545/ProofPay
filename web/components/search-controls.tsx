"use client";

import { useEffect, useState } from "react";
import { CATEGORIES, CURRENCY, categoryLabel, money } from "@/lib/agents";
import { api, amountText } from "@/lib/market-client";
import type { Service } from "@/lib/market";
import type { Badge, Sort } from "@/lib/search";

export type Filters = { q: string; category: string; min: string; max: string; maxHours: string; sort: Sort };
export const EMPTY: Filters = { q: "", category: "", min: "", max: "", maxHours: "", sort: "relevance" };
export type Hit = { service: Service; score: number; badge: Badge; mine: boolean };
type SearchOut = { results: Hit[]; total: number; related: string[] };

/** Runs the search a moment after the person stops typing, and ignores answers that arrive late. */
export function useSearch(f: Filters) {
  const [out, setOut] = useState<SearchOut | null>(null);
  const [error, setError] = useState("");
  const key = JSON.stringify(f);
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(async () => {
      const u = new URLSearchParams();
      if (f.q.trim()) u.set("q", f.q.trim());
      if (f.category) u.set("category", f.category);
      if (f.min) u.set("min", f.min);
      if (f.max) u.set("max", f.max);
      if (f.maxHours) u.set("maxHours", f.maxHours);
      u.set("sort", f.sort);
      const r = await api<SearchOut>(`/api/market/search?${u}`);
      if (!live) return;
      if (r.ok) {
        setOut(r.data);
        setError("");
      } else setError(r.error);
    }, 280);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { out, error };
}

const box =
  "border-2 border-ink bg-paper-raised px-3 py-2 text-sm text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

const SORT_LABEL: Record<Sort, string> = { relevance: "Best match", price_asc: "Price: low to high", price_desc: "Price: high to low", fastest: "Fastest delivery", trusted: "Most trusted" };

export function SearchControls({ value, onChange, count }: { value: Filters; onChange: (f: Filters) => void; count?: number }) {
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });
  const dirty = JSON.stringify({ ...value, sort: "relevance" }) !== JSON.stringify(EMPTY);
  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Search services</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-ink-soft" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input type="search" value={value.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search, e.g. “remove duplicates from csv”" maxLength={80} className={`${box} w-full py-3 pl-10 text-base`} />
      </label>
      <div className="flex flex-wrap gap-2">
        {[{ id: "", label: "All" }, ...CATEGORIES.filter((c) => c.id !== "GENERAL")].map((c) => (
          <button key={c.id} type="button" onClick={() => set({ category: c.id })} className={`border-2 px-3 py-1.5 text-xs font-medium ${value.category === c.id ? "border-ink bg-ink text-paper" : "border-line-strong text-ink hover:border-ink"}`}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-soft">
          Price from
          <input type="number" min={0} inputMode="decimal" value={value.min} onChange={(e) => set({ min: e.target.value })} placeholder="0" className={`${box} mt-1 block w-24`} />
        </label>
        <label className="text-xs text-ink-soft">
          to ({CURRENCY})
          <input type="number" min={0} inputMode="decimal" value={value.max} onChange={(e) => set({ max: e.target.value })} placeholder="any" className={`${box} mt-1 block w-24`} />
        </label>
        <label className="text-xs text-ink-soft">
          Delivered within
          <select value={value.maxHours} onChange={(e) => set({ maxHours: e.target.value })} className={`${box} mt-1 block`}>
            <option value="">Any time</option>
            <option value="6">6 hours</option>
            <option value="12">12 hours</option>
            <option value="24">1 day</option>
            <option value="48">2 days</option>
            <option value="168">7 days</option>
          </select>
        </label>
        <label className="text-xs text-ink-soft">
          Sort by
          <select value={value.sort} onChange={(e) => set({ sort: e.target.value as Sort })} className={`${box} mt-1 block`}>
            {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        {dirty && (
          <button type="button" onClick={() => onChange({ ...EMPTY, sort: value.sort })} className="pb-2 text-sm text-ink-soft underline">
            Clear filters
          </button>
        )}
        {count !== undefined && (
          <span aria-live="polite" className="ml-auto pb-2 font-mono text-xs text-ink-soft">
            {count} result{count === 1 ? "" : "s"}
          </span>
        )}
      </div>
    </div>
  );
}

const replyText = (ms: number) => (ms < 90_000 ? "under 2 min" : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 3_600_000)}h`);

export function TrustBadges({ badge }: { badge: Badge }) {
  const chip = "border border-line-strong px-2 py-0.5 font-mono text-[0.68rem] text-ink";
  if (badge.isNew && badge.paid === 0) return <span className={`${chip} text-ink-soft`}>New seller</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {badge.paid > 0 && <span className={`${chip} border-verified text-verified`}>{badge.paid} paid job{badge.paid === 1 ? "" : "s"}</span>}
      {badge.acceptancePct !== null && <span className={chip}>{badge.acceptancePct}% accepted</span>}
      {badge.replyMs !== null && <span className={chip}>replies in {replyText(badge.replyMs)}</span>}
    </span>
  );
}

export function ListingCard({ hit, action }: { hit: Hit; action?: React.ReactNode }) {
  const s = hit.service;
  return (
    <li className="sketch-card sketch-card-sm flex flex-col bg-paper-raised p-4 sm:p-5">
      <p className="font-mono text-[0.7rem] text-ink-soft uppercase">
        {s.vendorName}
        {s.agentBacked && <span className="ml-2 border border-ink bg-[#e3f4ec] px-1.5 py-0.5 text-ink">AGENT-BACKED</span>}
        {s.demo && <span className="ml-2 border border-ink px-1.5 py-0.5 text-ink">DEMO</span>}
        {hit.mine && <span className="ml-2 border border-verified px-1.5 py-0.5 text-verified">yours</span>}
      </p>
      <p className="mt-1 font-display text-lg font-semibold tracking-[-0.02em] text-ink">{s.title}</p>
      {s.description && <p className="mt-1 text-sm text-ink-soft">{s.description}</p>}
      <div className="mt-3">
        <TrustBadges badge={hit.badge} />
      </div>
      <p className="mt-3 font-mono text-[0.72rem] text-ink-soft">
        {categoryLabel(s.category)} · {s.turnaroundHours}h delivery
      </p>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="font-mono text-sm text-ink">from {amountText(s.price)}</span>
        {action}
      </div>
    </li>
  );
}

export const priceText = (n: number) => `${money(n)} ${CURRENCY}`;
