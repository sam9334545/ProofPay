import { NextResponse, type NextRequest } from "next/server";
import { authed, run } from "@/lib/market-api";
import { computeContextualReputation } from "@/lib/reputation";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const rep = await run(false, (db) => computeContextualReputation(db, s.address));
  if (s.role === "vendor") {
    return NextResponse.json({
      derivedFromRealEvents: rep.derivedFromRealEvents,
      note: rep.note,
      agents: [],
      vendors: rep.vendors.filter((v) => v.vendor === s.address),
    });
  }
  return NextResponse.json(rep);
}
