import { NextResponse, type NextRequest } from "next/server";
import { authed, reply, run } from "@/lib/market-api";
import { vendorStats } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  return reply(await run(false, (db) => ({ ok: true as const, data: vendorStats(db, s.address) })));
}
