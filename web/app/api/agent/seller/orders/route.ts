import { NextResponse, type NextRequest } from "next/server";
import { vendorAgentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { forRole } from "@/lib/market-api";
import { listOrders } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const auth = await vendorAgentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const statusFilter = new URL(req.url).searchParams.get("status")?.trim();
  const orders = await runWithDbAndAnchor(false, (db) => {
    const all = listOrders(db, auth.session).map((o) => forRole(o, "vendor"));
    return statusFilter ? all.filter((o) => o.status === statusFilter) : all;
  });

  return NextResponse.json({ orders }, { headers: { "cache-control": "no-store" } });
}
