import { CATEGORIES, categoryLabel, type Agent, type Category } from "@/lib/agents";
import type { Service } from "@/lib/market";
import type { Signal } from "@/lib/market-store";

/**
 * Market insights from plain counting and sorting, no AI: every number can be traced to the signals
 * and listings it came from. Pure functions so they can be tested against hand-computed answers.
 */

const DAY = 86_400_000;
/** A keyword or search phrase is only shown if at least this many separate signals back it. */
export const PRIVACY_FLOOR = 3;

export type Range = { min: number; median: number; avg: number; max: number; count: number };

export const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function range(xs: number[]): Range | null {
  if (!xs.length) return null;
  const sum = xs.reduce((a, b) => a + b, 0);
  return { min: Math.min(...xs), median: Math.round(median(xs)), avg: Math.round(sum / xs.length), max: Math.max(...xs), count: xs.length };
}

export type CatStats = {
  category: Category;
  label: string;
  listings: number;
  sellers: number;
  listed: Range | null;
  paid: Range | null;
  thisWeek: number;
  lastWeek: number;
  /** Percent change in requests vs the week before; null when there was nothing to compare with. */
  deltaPct: number | null;
  series: number[];
  formats: { format: string; pct: number }[];
  avgMinChars: number | null;
  avgBudget: number | null;
};

const within = (s: Signal, from: number, to: number) => s.at >= from && s.at < to;

export function categoryStats(signals: Signal[], services: Service[], agents: Agent[], category: Category, now: number): CatStats {
  const open = services.filter((s) => s.category === category && s.active);
  const demand = signals.filter((s) => s.type === "demand" && s.category === category);
  const thisWeek = demand.filter((s) => within(s, now - 7 * DAY, now + 1)).length;
  const lastWeek = demand.filter((s) => within(s, now - 14 * DAY, now - 7 * DAY)).length;
  const series = Array.from({ length: 14 }, (_, i) => {
    const start = now - (14 - i) * DAY;
    return demand.filter((s) => within(s, start, start + DAY)).length;
  });
  const recent = demand.filter((s) => s.at >= now - 14 * DAY);
  const byFormat = new Map<string, number>();
  for (const s of recent) if (s.format) byFormat.set(s.format, (byFormat.get(s.format) ?? 0) + 1);
  const total = [...byFormat.values()].reduce((a, b) => a + b, 0);
  const mins = recent.map((s) => s.minChars).filter((n): n is number => typeof n === "number" && n > 0);
  const budgets = agents.filter((a) => a.category === category && a.status === "active" && !a.parentId).map((a) => a.budget);
  return {
    category,
    label: categoryLabel(category),
    listings: open.length,
    sellers: new Set(open.map((s) => s.vendor)).size,
    listed: range(open.map((s) => s.price)),
    paid: range(signals.filter((s) => s.type === "paid" && s.category === category && s.at >= now - 30 * DAY && typeof s.amount === "number").map((s) => s.amount as number)),
    thisWeek,
    lastWeek,
    deltaPct: lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null,
    series,
    formats: total >= PRIVACY_FLOOR ? [...byFormat.entries()].sort((a, b) => b[1] - a[1]).map(([format, n]) => ({ format, pct: Math.round((n / total) * 100) })) : [],
    avgMinChars: mins.length >= PRIVACY_FLOOR ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
    avgBudget: budgets.length ? Math.round(budgets.reduce((a, b) => a + b, 0) / budgets.length) : null,
  };
}

export const allCategories = (signals: Signal[], services: Service[], agents: Agent[], now: number) =>
  CATEGORIES.filter((c) => c.id !== "GENERAL").map((c) => categoryStats(signals, services, agents, c.id, now));

export const normaliseQuery = (q: string) => q.toLowerCase().replace(/[^a-z0-9ऀ-ॿ\s]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

/** What people search for, grouped, with the privacy floor applied. */
export function topSearches(signals: Signal[], now: number, category?: Category, limit = 8) {
  const counts = new Map<string, number>();
  for (const s of signals) {
    if (s.type !== "search" || !s.query || s.at < now - 14 * DAY) continue;
    if (category && s.category !== category) continue;
    const q = normaliseQuery(s.query);
    if (q.length >= 2) counts.set(q, (counts.get(q) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= PRIVACY_FLOOR).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([query, count]) => ({ query, count }));
}

export type Opportunity = { category: Category; label: string; requests: number; sellers: number };

/** Plenty of requests, hardly any sellers: where a new seller has the best odds. */
export function opportunities(stats: CatStats[], limit = 3): Opportunity[] {
  return stats
    .filter((s) => s.thisWeek >= 5 && s.sellers <= 1)
    .sort((a, b) => b.thisWeek / Math.max(1, b.sellers) - a.thisWeek / Math.max(1, a.sellers))
    .slice(0, limit)
    .map((s) => ({ category: s.category, label: s.label, requests: s.thisWeek, sellers: s.sellers }));
}

export type Position = {
  serviceId: string;
  title: string;
  price: number;
  reference: number | null;
  referenceKind: "paid" | "listed" | null;
  diffPct: number | null;
  /** Share of other open listings in the category that cost less than this one (0 to 100). */
  cheaperThanPct: number | null;
  verdict: "above" | "below" | "inline" | "unknown";
  suggestedPrice: number | null;
  message: string;
};

const nice = (n: number) => (n >= 200 ? Math.round(n / 10) * 10 : Math.round(n));

export function position(service: Service, stats: CatStats, others: Service[]): Position {
  const base = { serviceId: service.id, title: service.title, price: service.price };
  const reference = stats.paid?.median ?? (stats.listed && stats.listed.count >= 2 ? stats.listed.median : null);
  const kind = stats.paid ? ("paid" as const) : reference !== null ? ("listed" as const) : null;
  const peers = others.filter((o) => o.id !== service.id && o.category === service.category && o.active);
  const cheaperThanPct = peers.length ? Math.round((peers.filter((o) => o.price < service.price).length / peers.length) * 100) : null;
  if (reference === null || reference <= 0) {
    return { ...base, reference: null, referenceKind: null, diffPct: null, cheaperThanPct, verdict: "unknown", suggestedPrice: null, message: "Not enough market data yet to compare your price." };
  }
  const diffPct = Math.round(((service.price - reference) / reference) * 100);
  const what = kind === "paid" ? "what buyers actually paid" : "the other listings";
  if (diffPct > 15) {
    return { ...base, reference, referenceKind: kind, diffPct, cheaperThanPct, verdict: "above", suggestedPrice: nice(reference), message: `You are ${diffPct}% above ${what} (typically ${reference} DemoINR). Matching it would make you more competitive.` };
  }
  if (diffPct < -25) {
    return { ...base, reference, referenceKind: kind, diffPct, cheaperThanPct, verdict: "below", suggestedPrice: nice(reference * 0.9), message: `You are ${Math.abs(diffPct)}% below ${what} (typically ${reference} DemoINR). You may be leaving money on the table.` };
  }
  return { ...base, reference, referenceKind: kind, diffPct, cheaperThanPct, verdict: "inline", suggestedPrice: null, message: `Your price is in line with ${what} (typically ${reference} DemoINR).` };
}

/** Plain sentences for the top of the page. Each one is backed by a number shown elsewhere on the page. */
export function digest(stats: CatStats[], mine: Position[], mainCategory: Category | null): string[] {
  const out: string[] = [];
  const rising = stats.filter((s) => s.thisWeek >= 4 && s.deltaPct !== null && s.deltaPct >= 15).sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0))[0];
  if (rising) out.push(`Demand for ${rising.label} is up ${rising.deltaPct}% this week (${rising.thisWeek} requests, ${rising.lastWeek} last week).`);
  else out.push("Demand is steady across categories this week.");
  const falling = stats.filter((s) => s.lastWeek >= 4 && s.deltaPct !== null && s.deltaPct <= -20).sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0))[0];
  if (falling) out.push(`${falling.label} is cooling down: ${Math.abs(falling.deltaPct ?? 0)}% fewer requests than last week.`);
  const main = stats.find((s) => s.category === mainCategory);
  if (main?.formats[0]) out.push(`Buyers ask for ${main.formats[0].format === "any" ? "any file type" : main.formats[0].format.toUpperCase()} in ${main.formats[0].pct}% of ${main.label} requests${main.avgMinChars ? `, usually at least ${main.avgMinChars} characters` : ""}.`);
  if (main?.paid) out.push(`The typical paid price for ${main.label} is ${main.paid.median} DemoINR (median of ${main.paid.count} recent jobs, range ${main.paid.min} to ${main.paid.max}).`);
  const off = mine.find((m) => m.verdict === "above" || m.verdict === "below");
  if (off) out.push(off.message);
  const gap = opportunities(stats, 1)[0];
  if (gap) out.push(`Opportunity: ${gap.label} has ${gap.requests} requests this week and ${gap.sellers === 0 ? "no sellers" : "only 1 seller"}.`);
  return out.slice(0, 5);
}
