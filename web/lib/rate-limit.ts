import { allowPersistent } from "@/lib/market-store";

/** In-memory fixed-window limiter for synchronous hot paths. */
const hits = new Map<string, { n: number; reset: number }>();

export function allow(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const hit = hits.get(key);
  if (!hit || hit.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return true;
  }
  hit.n += 1;
  return hit.n <= max;
}

/** Persistent PostgreSQL/PGlite-backed rate limiter for auth, anchor retries, and shared limits across restarts. */
export async function allowDb(key: string, max: number, windowMs: number): Promise<boolean> {
  return allowPersistent(key, max, windowMs);
}

export const clientIp = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("cf-connecting-ip") || "local";
