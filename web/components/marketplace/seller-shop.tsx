"use client";

import { useCallback, useEffect, useState } from "react";
import { money } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Service } from "@/lib/market";

type Row = { service: Service; badge: { paid: number }; mine?: boolean; verified?: boolean };

const SORTS = [
  ["top", "Best rated"],
  ["cheap", "Lowest price"],
  ["fast", "Fastest"],
] as const;

/** "[DEMO] Sharma Data Works, Jaipur" -> the shop name and the city. */
function split(name: string) {
  const clean = name.replace("[DEMO] ", "");
  const i = clean.lastIndexOf(", ");
  return i > 0 ? { shop: clean.slice(0, i), city: clean.slice(i + 2) } : { shop: clean, city: "" };
}

/** Sellers as shop cards: who they are, where, how much and how soon. */
export function SellerShop({ onPick, picked }: { onPick?: (vendorName: string) => void; picked?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("top");
  const [shown, setShown] = useState(9);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    const r = await api<{ results: Row[] }>(`/api/market/search?category=DATA_PROCESSING&sort=${sort === "cheap" ? "price_asc" : sort === "fast" ? "fastest" : "trusted"}&q=${encodeURIComponent(q)}`);
    if (r.ok) setRows(r.data.results);
    setState(r.ok ? "ready" : "error");
  }, [q, sort]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(id);
  }, [load]);

  const cities = [...new Set(rows.map((r) => split(r.service.vendorName).city).filter(Boolean))].sort();
  const list = rows
    .filter((r) => !city || split(r.service.vendorName).city === city)
    .sort((a, b) => (sort === "top" ? (b.service.sample?.rating ?? 0) - (a.service.sample?.rating ?? 0) : 0));

  return (
    <section aria-label="Sellers" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-display text-xl font-semibold text-ink">Sellers for data work</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sellers" placeholder="Search" className="border-2 border-ink bg-paper px-2.5 py-1.5 text-sm text-ink" />
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" className="border-2 border-ink bg-paper px-2 py-1.5 text-sm text-ink">
          <option value="">All cities</option>
          {cities.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort by" className="border-2 border-ink bg-paper px-2 py-1.5 text-sm text-ink">
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {state === "loading" && <p className="text-sm text-ink-soft">Opening the market…</p>}
      {state === "error" && <p role="alert" className="text-sm text-blocked">Could not load sellers.</p>}
      {state === "ready" && list.length === 0 && <p className="border-2 border-dashed border-line-strong p-6 text-center text-sm text-ink-soft">No seller matches that.</p>}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.slice(0, shown).map(({ service: s, badge, verified }) => {
          const { shop, city: where } = split(s.vendorName);
          const on = picked === s.vendorName;
          return (
            <li key={s.id} className={`flex flex-col border-2 bg-paper-raised p-3 ${on ? "border-verified shadow-[3px_3px_0_0_var(--verified)]" : "border-ink"}`}>
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper font-display font-semibold text-ink">{shop.charAt(0)}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{shop} {verified && <span title={s.demo ? "Sample badge on a demo seller" : "Business details checked for correct format"} className="text-verified">✓<span className="sr-only">Verified</span></span>}</p>
                  <p className="text-xs text-ink-soft">{where || "Registered seller"}</p>
                </div>
                {s.demo && <span className="ml-auto border border-line-strong px-1 text-[0.6rem] text-ink-soft">DEMO</span>}
              </div>
              <p className="mt-2 text-sm text-ink">{s.title.replace(" [DEMO]", "")}</p>
              <p className="mt-1 text-xs text-ink-soft">
                {s.sample ? `★ ${s.sample.rating.toFixed(1)} · ${s.sample.jobs} jobs (sample)` : badge.paid ? `${badge.paid} paid jobs` : "New seller"} · in {s.turnaroundHours} hours
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-lg font-semibold text-ink">₹{money(s.price)}{s.negotiable && <span className="ml-1 text-[0.65rem] font-normal text-verified">bargains</span>}</p>
                {onPick && (
                  <button type="button" aria-pressed={on} onClick={() => onPick(on ? "" : s.vendorName)} className={`border-2 border-ink px-3 py-1 text-xs font-semibold ${on ? "bg-verified text-paper" : "bg-paper text-ink hover:bg-ink hover:text-paper"}`}>
                    {on ? "Chosen ✓" : "Choose"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 9)} className="w-full border-2 border-ink bg-paper-raised py-2 text-sm font-medium text-ink">
          Show more sellers ({list.length - shown} more)
        </button>
      )}
    </section>
  );
}
