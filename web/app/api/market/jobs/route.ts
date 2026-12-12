import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";

/** The owner's past requests, newest first. */
export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const out = await run(false, (db) => ({ jobs: (db.jobs ?? []).filter((j) => j.owner === s.address).reverse() }));
  if (out instanceof NextResponse) return out;
  return NextResponse.json(out, { headers: { "cache-control": "no-store" } });
}
