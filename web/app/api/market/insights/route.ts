import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { marketInsights } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const category = new URL(req.url).searchParams.get("category") ?? undefined;
  return NextResponse.json(await run(false, (db, now) => marketInsights(db, s, category, now)));
}
