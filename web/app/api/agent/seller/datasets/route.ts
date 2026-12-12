import { NextResponse, type NextRequest } from "next/server";
import { listOwnerOrVendorDatasets } from "@/lib/advanced-features";
import { vendorAgentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";

export async function GET(req: NextRequest) {
  const auth = await vendorAgentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const orderId = new URL(req.url).searchParams.get("orderId")?.trim();
  const datasets = await runWithDbAndAnchor(false, (db) => {
    const active = listOwnerOrVendorDatasets(db, auth.vendor, "vendor");
    return orderId ? active.filter((d) => d.orderId === orderId) : active;
  });

  return NextResponse.json({ datasets }, { headers: { "cache-control": "no-store" } });
}
