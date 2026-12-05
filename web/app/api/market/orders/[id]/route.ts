import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, forRole, readJson, reply, run } from "@/lib/market-api";
import { actOnOrder, orderDetail, type Action } from "@/lib/market-ops";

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
  const body = await readJson(req);
  const action = ACTIONS.find((a) => a === body?.action);
  if (!body || !action) return bad("That action is not valid.");
  const res = await run(true, (db, now) =>
    actOnOrder(db, s, id.slice(0, 40), action, { reason: String(body.reason ?? ""), name: String(body.name ?? ""), text: typeof body.text === "string" ? body.text : "" }, now)
  );
  return reply(res, (o) => forRole(o, s.role));
}
