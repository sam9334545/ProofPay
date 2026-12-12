import { cleanText } from "@/lib/agents";
import type { Criteria } from "@/lib/market";
import { advance, ensureLedger, purgeMock } from "@/lib/market-ops";
import { withDb, type Db } from "@/lib/market-store";

const FORMATS: Criteria["format"][] = ["any", "csv", "json", "txt"];

export function cleanCriteriaNotes(raw?: Partial<Criteria>): Criteria {
  const format = FORMATS.find((f) => f === raw?.format) ?? "any";
  const minChars = Math.min(100_000, Math.max(0, Math.round(Number(raw?.minChars) || 0)));
  return { format, minChars, notes: cleanText(String(raw?.notes ?? ""), 200) };
}

/** Runs an async or sync transaction inside withDb after ticking ledger/mock/expiry state. */
export function runWithDbAndAnchor<T>(write: boolean, fn: (db: Db, now: number) => T | Promise<T>): Promise<T> {
  return withDb(async (db, touch) => {
    const now = Date.now();
    if (process.env.DEMO_MODE !== "1" && purgeMock(db, now)) touch();
    if (ensureLedger(db)) touch();
    if (advance(db, now)) touch();
    const out = await fn(db, now);
    if (write) touch();
    return out;
  });
}
