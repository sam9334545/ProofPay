import { NextResponse, type NextRequest } from "next/server";
import { authed, forRole, run } from "@/lib/market-api";
import { exportData } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const data = await run(false, (db, now) => exportData(db, s, now));
  const body = JSON.stringify({ ...data, orders: data.orders.map((o) => forRole(o, s.role)) }, null, 2);
  return new NextResponse(body, {
    headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="proofpay-my-data.json"', "cache-control": "no-store" },
  });
}
