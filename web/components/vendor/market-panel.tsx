"use client";

import { useState } from "react";
import { EMPTY, ListingCard, SearchControls, useSearch, type Filters } from "@/components/search-controls";
import { categoryLabel, type Category } from "@/lib/agents";

/** The seller's view of the whole marketplace: competing listings, searchable. */
export function MarketPanel({ initialQuery, onInsights }: { initialQuery: string; onInsights: () => void }) {
  const [f, setF] = useState<Filters>({ ...EMPTY, q: initialQuery });
  const { out, error } = useSearch(f);
  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-sm text-ink-soft">
        See what other sellers offer, at what price and how fast. Names are public here, like in any marketplace; the price benchmarks are on the{" "}
        <button type="button" onClick={onInsights} className="underline">Insights</button> tab.
      </p>
      <SearchControls value={f} onChange={setF} count={out?.total} />
      {error && <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">{error}</p>}
      {out && out.results.length === 0 ? (
        <div className="border-2 border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-soft">
          <p>Nobody matches that, so there may be room for you.</p>
          {out.related.length > 0 && (
            <p className="mt-2">
              Try:{" "}
              {out.related.map((c) => (
                <button key={c} type="button" onClick={() => setF({ ...EMPTY, category: c })} className="mx-1 underline">{categoryLabel(c as Category)}</button>
              ))}
            </p>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{out?.results.map((h) => <ListingCard key={h.service.id} hit={h} />)}</ul>
      )}
    </div>
  );
}
