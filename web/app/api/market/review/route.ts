import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { spendReview } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  return NextResponse.json(await run(false, (db, now) => spendReview(db, s, now)));
}
