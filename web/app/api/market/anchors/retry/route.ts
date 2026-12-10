import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, run } from "@/lib/market-api";
import { processAnchorQueue } from "@/lib/market-ops";
import { allowDb } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;

  const body = await readJson(req, 1000).catch(() => null);
  const rawOrderId = req.nextUrl.searchParams.get("orderId") ?? (typeof body?.orderId === "string" ? body.orderId : "");
  const orderId = rawOrderId.trim().slice(0, 40);
  if (!orderId) return bad("Explicit orderId is required.", 400);

  if (!(await allowDb(`anchor-retry:${s.address}`, 10, 60 * 60_000))) {
    return bad("Anchor retry limit reached (max 10 retries per hour per wallet).", 429);
  }

  const ownership = await run(false, (db) => {
    const o = db.orders.find((x) => x.id === orderId);
    if (!o) return { status: 404 as const, error: "Order not found." };
    if (s.role !== "owner" || o.owner !== s.address) {
      return { status: 403 as const, error: "Only the owner of this order can retry anchoring." };
    }
    return { ok: true as const };
  });
  if ("error" in ownership) return bad(ownership.error ?? "Anchor retry denied.", ownership.status);

  // Executes Claim TX -> external RPC send (no lock) -> Commit TX.
  await processAnchorQueue(orderId, { explicitRetry: true });

  const out = await run(false, (db) => ({
    jobs: (db.anchorJobs ?? []).filter((j) => j.orderId === orderId).slice(-20),
  }));
  return NextResponse.json(out);
}
