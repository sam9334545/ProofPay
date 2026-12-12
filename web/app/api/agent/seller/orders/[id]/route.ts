import { NextResponse, type NextRequest } from "next/server";
import { vendorAgentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { bad, forRole, readJson } from "@/lib/market-api";
import { actOnOrder, processAnchorQueue } from "@/lib/market-ops";

const SELLER_ACTIONS = ["accept", "decline", "submit", "dispute", "dispute_respond"] as const;
type SellerAction = (typeof SELLER_ACTIONS)[number];
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await vendorAgentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const oid = id.slice(0, 40);
  const body = await readJson(req);
  const action = SELLER_ACTIONS.find((a) => a === body?.action) as SellerAction | undefined;
  if (!body || !action) return bad("Valid seller action required: accept, decline, submit, dispute, dispute_respond.");

  const res = await runWithDbAndAnchor(true, (db, now) =>
    actOnOrder(
      db,
      auth.session,
      oid,
      action,
      {
        reason: String(body.reason ?? ""),
        name: String(body.name ?? ""),
        text: typeof body.text === "string" ? body.text : "",
        ...(body.vendorPct !== undefined ? { vendorPct: Number(body.vendorPct) } : {}),
      },
      now
    )
  );
  if (!res.ok) return bad(res.error, res.status);

  if (["submit", "decline", "dispute"].includes(action)) {
    await processAnchorQueue(oid).catch(() => undefined);
    const updated = await runWithDbAndAnchor(false, (db) => db.orders.find((o) => o.id === oid) ?? null);
    if (updated) return NextResponse.json(forRole(updated, "vendor"), { headers: { "cache-control": "no-store" } });
  }

  return NextResponse.json(forRole(res.data, "vendor"), { headers: { "cache-control": "no-store" } });
}
