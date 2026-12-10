"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { CATEGORIES, categoryLabel, type Category } from "@/lib/agents";
import { amountText, api, ago } from "@/lib/market-client";
import type { Service } from "@/lib/market";
import type { marketInsights } from "@/lib/market-ops";

type Insights = ReturnType<typeof marketInsights>;

const Delta = ({ pct }: { pct: number | null }) =>
  pct === null ? <span className="font-mono text-xs text-ink-soft">new</span> : (
    <span className={`font-mono text-xs ${pct > 0 ? "text-verified" : pct < 0 ? "text-blocked" : "text-ink-soft"}`}>
      {pct > 0 ? "▲" : pct < 0 ? "▼" : "▬"} {Math.abs(pct)}%
    </span>
  );

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="sketch-card sketch-card-sm min-w-0 bg-paper-raised p-4 sm:p-5">
      <h3 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-ink-soft">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function InsightsPanel({ services, now, onSaved, onSearch }: { services: Service[]; now: number; onSaved: (s: Service) => void; onSearch: (q: string) => void }) {
  const [data, setData] = useState<Insights | null>(null);
  const [focus, setFocus] = useState<Category | "">("");
  const [error, setError] = useState("");
  const [applying, setApplying] = useState("");

  const load = useCallback(async (cat: string) => {
    const r = await api<Insights>(`/api/market/insights${cat ? `?category=${cat}` : ""}`);
    if (r.ok) {
      setData(r.data);
      setError("");
    } else setError(r.error);
  }, []);

  useEffect(() => {
    let live = true;
    void api<Insights>(`/api/market/insights${focus ? `?category=${focus}` : ""}`).then((r) => {
      if (!live) return;
      if (r.ok) {
        setData(r.data);
        setError("");
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [focus]);

  const apply = async (serviceId: string, price: number) => {
    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return;
    setApplying(serviceId);
    const r = await api<Service>("/api/market/services", { body: { ...svc, price } });
    setApplying("");
    if (r.ok) {
      onSaved(r.data);
      await load(focus);
    } else setError(r.error);
  };

  if (error && !data) return <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">{error}</p>;
  if (!data) return <p className="font-mono text-sm text-ink-soft">Reading the market…</p>;
  const f = data.focusStats;
  const active = (focus || data.focus) as Category;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-ink-soft">
          What buyers want and what things cost, worked out from real requests, payments and searches. Updated {ago(data.updatedAt, now || data.updatedAt)}.
        </p>
      </div>

      <section aria-label="Today's insights" className="sketch-card bg-paper-raised p-5 sm:p-6">
        <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Today for you</p>
        <ul className="mt-3 space-y-2.5">
          {data.digest.map((line, i) => (
            <li key={i} className="flex gap-3 text-[0.95rem] text-ink">
              <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 border-2 border-ink bg-verified" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>

      <div role="group" aria-label="Choose a category" className="flex flex-wrap gap-2">
        {CATEGORIES.filter((c) => c.id !== "GENERAL").map((c) => (
          <button key={c.id} type="button" onClick={() => setFocus(c.id)} className={`border-2 px-3 py-1.5 text-xs font-medium ${active === c.id ? "border-ink bg-ink text-paper" : "border-line-strong text-ink hover:border-ink"}`}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Paid price" hint={`What buyers actually paid for ${f.label}`}>
          {f.paid ? (
            <>
              <p className="font-display text-3xl font-semibold tracking-[-0.03em] text-ink">{amountText(f.paid.median)}</p>
              <p className="font-mono text-xs text-ink-soft">median of {f.paid.count} jobs · {f.paid.min} to {f.paid.max}</p>
            </>
          ) : <p className="text-sm text-ink-soft">No paid jobs yet in this category.</p>}
        </Card>
        <Card title="Listed prices" hint={`${f.listings} open listing${f.listings === 1 ? "" : "s"} from ${f.sellers} seller${f.sellers === 1 ? "" : "s"}`}>
          {f.listed ? (
            <>
              <p className="font-display text-3xl font-semibold tracking-[-0.03em] text-ink">{amountText(f.listed.median)}</p>
              <p className="font-mono text-xs text-ink-soft">median · {f.listed.min} to {f.listed.max}</p>
            </>
          ) : <p className="text-sm text-ink-soft">Nobody is selling this yet. You could be first.</p>}
        </Card>
        <Card title="Requests this week" hint="Buyers asking for this">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-3xl font-semibold tracking-[-0.03em] text-ink">{f.thisWeek}</p>
              <p className="font-mono text-xs text-ink-soft">{f.lastWeek} last week · <Delta pct={f.deltaPct} /></p>
            </div>
            <Sparkline series={f.series} />
          </div>
        </Card>
        <Card title="What they ask for" hint="Last 14 days">
          {f.formats.length ? (
            <ul className="space-y-1 text-sm text-ink">
              {f.formats.slice(0, 3).map((x) => (
                <li key={x.format} className="flex justify-between gap-3"><span>{x.format === "any" ? "Any file type" : x.format.toUpperCase()}</span><span className="font-mono">{x.pct}%</span></li>
              ))}
              {f.avgMinChars ? <li className="pt-1 font-mono text-xs text-ink-soft">usually at least {f.avgMinChars} characters</li> : null}
            </ul>
          ) : <p className="text-sm text-ink-soft">Not enough requests to show a pattern yet.</p>}
          {f.avgBudget ? <p className="mt-2 font-mono text-xs text-ink-soft">agents here hold about {amountText(f.avgBudget)}</p> : null}
        </Card>
      </div>

      <Card title="Your prices against the market" hint="Compared with what buyers paid, or with other listings when there are no paid jobs yet">
        {data.mine.length === 0 ? (
          <p className="text-sm text-ink-soft">List a service to see how your price compares.</p>
        ) : (
          <ul className="space-y-4">
            {data.mine.map((m) => (
              <li key={m.serviceId} className="border-2 border-ink p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-ink">{m.title}</p>
                  <p className="font-mono text-sm text-ink">{amountText(m.price)}</p>
                </div>
                <p className={`mt-1 text-sm ${m.verdict === "above" ? "text-review" : m.verdict === "below" ? "text-authority" : "text-ink-soft"}`}>{m.message}</p>
                {m.cheaperThanPct !== null && <p className="mt-1 font-mono text-xs text-ink-soft">{m.cheaperThanPct}% of other open listings in this category cost less than yours</p>}
                {m.suggestedPrice !== null && m.suggestedPrice !== m.price && (
                  <button type="button" disabled={applying === m.serviceId} onClick={() => void apply(m.serviceId, m.suggestedPrice as number)} className="mt-2 border-2 border-ink bg-verified px-3 py-1.5 text-sm font-medium text-paper hover:brightness-95 disabled:opacity-50">
                    {applying === m.serviceId ? "Applying…" : `Change my price to ${amountText(m.suggestedPrice)}`}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Trending now" hint="Requests this week against last week. Tap a row to look closer.">
          <ul className="divide-y divide-line">
            {data.trending.map((t) => (
              <li key={t.category}>
                <button type="button" onClick={() => setFocus(t.category)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-paper">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{t.label}</span>
                    <span className="font-mono text-xs text-ink-soft">{t.thisWeek} this week · <Delta pct={t.deltaPct} /></span>
                  </span>
                  <Sparkline series={t.series} width={80} height={24} tone={(t.deltaPct ?? 0) < 0 ? "#b23a30" : "#0fa968"} />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card title="Where sellers are needed" hint="Lots of requests, hardly any sellers">
            {data.opportunities.length ? (
              <ul className="space-y-2 text-sm">
                {data.opportunities.map((o) => (
                  <li key={o.category} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-ink"><strong>{o.label}</strong> · {o.requests} requests, {o.sellers === 0 ? "no sellers" : "1 seller"}</span>
                    <button type="button" onClick={() => setFocus(o.category)} className="text-xs underline">Look closer</button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">Every busy category already has sellers.</p>}
          </Card>
          <Card title="What buyers search for" hint={`${categoryLabel(active)} first, then everything. Phrases only show once several people searched them.`}>
            {data.focusSearches.length || data.searches.length ? (
              <ul className="flex flex-wrap gap-2">
                {[...data.focusSearches, ...data.searches.filter((s) => !data.focusSearches.some((f2) => f2.query === s.query))].slice(0, 12).map((s) => (
                  <li key={s.query}>
                    <button type="button" onClick={() => onSearch(s.query)} className="border-2 border-line-strong px-2.5 py-1 text-xs text-ink hover:border-ink">
                      {s.query} <span className="font-mono text-ink-soft">{s.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">No phrase has been searched often enough to show.</p>}
          </Card>
        </div>
      </div>

      <Card title="You against the market" hint="From finished jobs only">
        {data.youVsMarket.yours ? (
          <ul className="grid gap-3 text-sm sm:grid-cols-3">
            <li>Reply time<span className="block font-mono text-ink">{data.youVsMarket.yours.replyMs !== null ? `${Math.round(data.youVsMarket.yours.replyMs / 60_000)} min` : "n/a"}<span className="text-ink-soft"> vs {data.youVsMarket.marketReplyMs !== null ? `${Math.round(data.youVsMarket.marketReplyMs / 60_000)} min` : "n/a"} market</span></span></li>
            <li>Accepted<span className="block font-mono text-ink">{data.youVsMarket.yours.acceptancePct ?? "n/a"}%<span className="text-ink-soft"> vs {data.youVsMarket.marketAcceptancePct ?? "n/a"}% market</span></span></li>
            <li>Paid jobs<span className="block font-mono text-ink">{data.youVsMarket.yours.paid}</span></li>
          </ul>
        ) : <p className="text-sm text-ink-soft">Finish a job and your reply time and track record will show up here next to the market.</p>}
      </Card>
    </div>
  );
}
