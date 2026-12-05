import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { processAnchorJobs } from "@/lib/market-ops";

export async function POST(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const out = await run(true, async (db, now) => {
    const orderId = req.nextUrl.searchParams.get("orderId") ?? undefined;
    await processAnchorJobs(db, orderId, now);
    const mine = new Set(db.orders.filter((o) => (s.role === "owner" ? o.owner === s.address : o.vendor === s.address)).map((o) => o.id));
    return {
      jobs: (db.anchorJobs ?? []).filter((j) => mine.has(j.orderId)).slice(-20),
    };
  });
  return NextResponse.json(out);
}
