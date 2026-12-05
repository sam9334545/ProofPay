import { NextResponse, type NextRequest } from "next/server";
import { computeImmuneSystem } from "@/lib/advanced-features";
import { authed, run } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const report = await run(false, (db, now) => computeImmuneSystem(db, s.address, now));
  return NextResponse.json(report);
}
