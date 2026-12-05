import { NextResponse, type NextRequest } from "next/server";
import { relayRecordReputation } from "@/lib/contract-relay";
import { authed, bad, forRole, readJson, reply, run } from "@/lib/market-api";
import { actOnOrder, orderDetail, processAnchorJobs, type Action } from "@/lib/market-ops";

const ACTIONS: Action[] = [
  "fund",
  "cancel",
  "accept",
  "decline",
  "submit",
  "release",
  "reject",
  "dispute",
  "dispute_respond",
  "dispute_resolve",
];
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
        ...(body.vendorPct !== undefined ? { vendorPct: Number(body.vendorPct) } : {}),
        ...(typeof body.rationale === "string" ? { rationale: body.rationale } : {}),
        ...(body.resolvedBy === "rule" || body.resolvedBy === "arbitrator" || body.resolvedBy === "mutual" ? { resolvedBy: body.resolvedBy } : {}),
        ...(onChainEscrow ? { onChainEscrow } : {}),
      },
      now
    )
  );
  if (!res.ok) return reply(res);

  // Automatic milestone anchoring & on-chain contextual reputation sync (non-blocking).
  if (["fund", "submit", "release", "reject", "cancel", "decline", "dispute", "dispute_resolve"].includes(action)) {
    await run(true, async (db, now) => {
      await processAnchorJobs(db, oid, now);
    }).catch(() => undefined);
    if (action === "release" || action === "dispute_resolve") {
      const o = res.data;
      await relayRecordReputation({
        subject: o.vendor,
        category: o.category,
        amount: action === "release" ? o.amount : (o.dispute?.vendorPayout ?? 0),
        positive: action === "release" || (o.dispute?.vendorBps ?? 0) >= 5000,
        evidenceId: `${o.id}:${action}`,
      }).catch(() => undefined);
    }
    const updated = await run(false, (db) => db.orders.find((o) => o.id === oid));
    if (updated) return NextResponse.json(forRole(updated, s.role));
  }

  return reply(res, (o) => forRole(o, s.role));
}
