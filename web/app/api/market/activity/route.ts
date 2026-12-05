import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { activityFeed } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  return NextResponse.json({ items: await run(false, (db) => activityFeed(db, s)) });
}
