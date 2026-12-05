import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, forRole, readJson, reply, run } from "@/lib/market-api";
import { actOnOrder, orderDetail, processAnchorJobs, type Action } from "@/lib/market-ops";

const ACTIONS: Action[] = ["fund", "cancel", "accept", "decline", "submit", "release", "reject"];
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const res = await run(false, (db) => orderDetail(db, s, id.slice(0, 40)));
  return reply(res, (d) => ({ ...d, order: forRole(d.order, s.role) }));
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const oid = id.slice(0, 40);
  const body = await readJson(req);
  const action = ACTIONS.find((a) => a === body?.action);
  if (!body || !action) return bad("That action is not valid.");

  const onChainEscrow =
    body.onChainEscrow && typeof body.onChainEscrow === "object"
      ? (body.onChainEscrow as NonNullable<Parameters<typeof actOnOrder>[4]["onChainEscrow"]>)
      : undefined;

  const res = await run(true, (db, now) =>
    actOnOrder(
      db,
      s,
      oid,
      action,
      {
        reason: String(body.reason ?? ""),
        name: String(body.name ?? ""),
        text: typeof body.text === "string" ? body.text : "",
        confirm: body.confirm === true,
        ...(onChainEscrow ? { onChainEscrow } : {}),
      },
      now
    )
  );
  if (!res.ok) return reply(res);

  // Automatic milestone anchoring (non-blocking: failures are recorded for retry and never break orders).
  if (["fund", "submit", "release", "reject", "cancel", "decline"].includes(action)) {
    await run(true, async (db, now) => {
      await processAnchorJobs(db, oid, now);
    }).catch(() => undefined);
    const updated = await run(false, (db) => db.orders.find((o) => o.id === oid));
    if (updated) return NextResponse.json(forRole(updated, s.role));
  }

  return reply(res, (o) => forRole(o, s.role));
}
