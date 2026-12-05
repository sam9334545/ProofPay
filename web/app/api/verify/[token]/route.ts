import { NextResponse, type NextRequest } from "next/server";
import { clientIp, allowDb } from "@/lib/rate-limit";
import { readOnChainGuardianStatus } from "@/lib/contract-relay";
import { run } from "@/lib/market-api";
import { publicReceipt } from "@/lib/market-ops";

type Ctx = { params: Promise<{ token: string }> };

/** Public on purpose: anyone holding an unguessable link can check the record. It carries no names or addresses. */
export async function GET(req: NextRequest, { params }: Ctx) {
  if (!(await allowDb(`verify:${clientIp(req)}`, 60, 60_000))) return NextResponse.json({ error: "Too many checks. Wait a moment." }, { status: 429 });
  const { token } = await params;
  const receipt = await run(false, (db) => publicReceipt(db, token.slice(0, 64)));
  if (!receipt) return NextResponse.json({ error: "This verification link does not exist or was turned off." }, { status: 404 });
  const onChainGuardian = await readOnChainGuardianStatus().catch(() => null);
  return NextResponse.json(
    {
      ...receipt,
      guardian: {
        ...receipt.guardian,
        onChainAddress: onChainGuardian?.onChainAddress ?? null,
        matchesOnChain: onChainGuardian?.matches ?? null,
        mismatchReason: onChainGuardian?.mismatchReason ?? receipt.guardian.error ?? null,
      },
    },
    { headers: { "cache-control": "no-store" } }
  );
}
