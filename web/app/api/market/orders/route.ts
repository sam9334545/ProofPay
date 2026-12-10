import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, forRole, readJson, reply, run } from "@/lib/market-api";
import { enrichOrderAsync, listOrders, proposeOrder } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const orders = await run(false, (db) => listOrders(db, s));
  return NextResponse.json({ orders: orders.map((o) => forRole(o, s.role)) });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 6000);
  if (!body) return bad("That request was not valid.");
  const res = await run(true, async (db, now) => {
    const r = proposeOrder(
      db,
      s,
      {
        agentId: String(body.agentId ?? ""),
        serviceId: String(body.serviceId ?? ""),
        amount: Number(body.amount),
        task: String(body.task ?? ""),
        criteria: body.criteria,
        negotiationId: typeof body.negotiationId === "string" ? body.negotiationId : undefined,
      },
      now
    );
    if (r.ok) {
      await enrichOrderAsync(db, s.address, r.data, now);
    }
    return r;
  });
  return reply(res);
}
