import { NextResponse, type NextRequest } from "next/server";
import { clientIp, allow } from "@/lib/rate-limit";
import { run } from "@/lib/market-api";
import { publicReceipt } from "@/lib/market-ops";

type Ctx = { params: Promise<{ token: string }> };

/** Public on purpose: anyone holding an unguessable link can check the record. It carries no names or addresses. */
export async function GET(req: NextRequest, { params }: Ctx) {
  if (!allow(`verify:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many checks. Wait a moment." }, { status: 429 });
  const { token } = await params;
  const receipt = await run(false, (db) => publicReceipt(db, token.slice(0, 64)));
  if (!receipt) return NextResponse.json({ error: "This verification link does not exist or was turned off." }, { status: 404 });
  return NextResponse.json(receipt, { headers: { "cache-control": "no-store" } });
}
