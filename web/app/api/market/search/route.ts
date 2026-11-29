import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { searchMarket } from "@/lib/market-ops";
import { allow } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  if (!allow(`search:${s.address}`, 90, 60_000)) return NextResponse.json({ error: "Too many searches. Wait a moment." }, { status: 429 });
  const u = new URL(req.url).searchParams;
  // Searches add an anonymous signal in memory; it is saved with the next real write, so typing never rewrites the file.
  const out = await run(false, (db, now) =>
    searchMarket(db, s, { q: u.get("q") ?? "", category: u.get("category") ?? undefined, min: u.get("min") ?? undefined, max: u.get("max") ?? undefined, maxHours: u.get("maxHours") ?? undefined, sort: u.get("sort") ?? undefined }, now)
  );
  return NextResponse.json(out);
}
