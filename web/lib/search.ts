import { categoryLabel } from "@/lib/agents";
import type { Service } from "@/lib/market";

/** Plain-language search over listings. No search engine: tokens, a few synonyms and honest scoring. */

export type Badge = { paid: number; acceptancePct: number | null; replyMs: number | null; isNew: boolean };
export type Sort = "relevance" | "price_asc" | "price_desc" | "fastest" | "trusted";
export type Params = { q: string; category?: string; min?: number; max?: number; maxHours?: number; sort: Sort };
export type Result = { service: Service; score: number; badge: Badge };

export const SORTS: Sort[] = ["relevance", "price_asc", "price_desc", "fastest", "trusted"];

const STOP = new Set(["the", "and", "for", "to", "of", "a", "an", "in", "on", "my", "me", "i", "need", "want", "with", "please"]);

const SYNONYMS: Record<string, string[]> = {
  dedupe: ["duplicate", "duplicates", "deduplicate", "clean"],
  duplicates: ["dedupe", "deduplicate", "clean"],
  cleaning: ["clean", "tidy", "fix"],
  clean: ["cleaning", "tidy", "fix"],
  spreadsheet: ["csv", "excel", "sheet"],
  csv: ["spreadsheet", "data"],
  logo: ["design", "brand"],
  translate: ["translation", "language", "hindi"],
  research: ["analysis", "report", "competitor"],
  bug: ["fix", "engineering", "code"],
};

export function tokenize(q: string): string[] {
  const base = q.toLowerCase().replace(/[^a-z0-9ऀ-ॿ\s]/g, " ").split(/\s+/).filter((t) => t.length >= 2 && !STOP.has(t));
  return [...new Set(base)].slice(0, 8);
}

export function scoreService(s: Service, tokens: string[]): number {
  if (!tokens.length) return 1;
  const title = s.title.toLowerCase();
  const desc = s.description.toLowerCase();
  const vendor = s.vendorName.toLowerCase();
  const cat = categoryLabel(s.category).toLowerCase();
  let score = 0;
  for (const t of tokens) {
    const alts = [t, ...(SYNONYMS[t] ?? [])];
    alts.forEach((w, i) => {
      const weight = i === 0 ? 1 : 0.5; // an exact word counts more than a related one
      if (title.split(/\W+/).some((x) => x.startsWith(w))) score += 5 * weight;
      else if (title.includes(w)) score += 3 * weight;
      if (vendor.includes(w)) score += 3 * weight;
      if (cat.includes(w)) score += 3 * weight;
      if (desc.includes(w)) score += 2 * weight;
    });
  }
  return score;
}

export const trustScore = (b: Badge) => b.paid * 3 + (b.acceptancePct ?? 0) / 10 + (b.replyMs !== null ? Math.max(0, 10 - b.replyMs / 60_000) : 0);

export function searchServices(services: Service[], badges: Map<string, Badge>, p: Params): Result[] {
  const tokens = tokenize(p.q);
  const noBadge: Badge = { paid: 0, acceptancePct: null, replyMs: null, isNew: true };
  const rows = services
    .filter((s) => s.active)
    .filter((s) => !p.category || s.category === p.category)
    .filter((s) => (p.min === undefined || s.price >= p.min) && (p.max === undefined || s.price <= p.max) && (p.maxHours === undefined || s.turnaroundHours <= p.maxHours))
    .map((service) => ({ service, score: scoreService(service, tokens), badge: badges.get(service.vendor) ?? noBadge }))
    .filter((r) => !tokens.length || r.score > 0);
  const by: Record<Sort, (a: Result, b: Result) => number> = {
    relevance: (a, b) => b.score - a.score || trustScore(b.badge) - trustScore(a.badge) || a.service.price - b.service.price,
    price_asc: (a, b) => a.service.price - b.service.price || b.score - a.score,
    price_desc: (a, b) => b.service.price - a.service.price || b.score - a.score,
    fastest: (a, b) => a.service.turnaroundHours - b.service.turnaroundHours || b.score - a.score,
    trusted: (a, b) => trustScore(b.badge) - trustScore(a.badge) || b.score - a.score,
  };
  return rows.sort(by[p.sort]);
}
