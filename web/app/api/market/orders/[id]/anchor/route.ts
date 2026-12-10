import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, forRole, reply, run } from "@/lib/market-api";
import { anchorPlan, anchorRecord } from "@/lib/market-ops";
import { sendAnchor } from "@/lib/anchor-relay";
import { allowDb } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ id: string }> };

/** Writes the order's newest fingerprint to Base Sepolia (or local EVM). Either side of the order may ask. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  if (!(await allowDb(`anchor:${s.address}`, 20, 60 * 60_000))) return bad("That is a lot of anchors for one hour. Try again later.", 429);
  const { id } = await params;
  const oid = id.slice(0, 40);

  const plan = await run(false, (db) => anchorPlan(db, s, oid));
  if (!plan.ok) return reply(plan);
  if (plan.data.alreadyDone) {
    return reply(await run(false, (db) => ({ ok: true as const, data: db.orders.find((o) => o.id === oid)! })), (o) => forRole(o, s.role));
  }
  let sent: { tx: string; block?: number; method: "calldata" | "anchor-log"; network: "base-sepolia" | "local-evm" };
  try {
    sent = await sendAnchor(plan.data.orderId, plan.data.headHash, plan.data.count);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/not switched on/.test(msg)) return bad(msg, 503);
    if (/insufficient funds|exceeds the balance|gas/i.test(msg)) return bad("The anchor wallet has no test ETH left. Fund it from a Base Sepolia faucet.", 503);
    return bad("The test network did not accept the anchor. Nothing was changed. Try again in a minute.", 502);
  }
  return reply(
    await run(true, (db, now) =>
      anchorRecord(db, s, oid, { ...sent, headHash: plan.data.headHash, count: plan.data.count, milestone: "MANUAL" }, now)
    ),
    (o) => forRole(o, s.role)
  );
}
