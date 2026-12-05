import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { shareOrder } from "@/lib/market-ops";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const body = await readJson(req, 500);
  const action = body?.action === "revoke" ? "revoke" : body?.action === "create" ? "create" : null;
  if (!action) return bad("Say whether to create or revoke the link.");
  return reply(await run(true, (db, now) => shareOrder(db, s, id.slice(0, 40), action, now)));
}
