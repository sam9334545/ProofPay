import { NextResponse, type NextRequest } from "next/server";
import { authed } from "@/lib/market-api";
import { relayerStatus } from "@/lib/anchor-relay";

/** Is anchoring switched on, and does the relayer have test ETH? Public address only. */
export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  return NextResponse.json(await relayerStatus());
}
