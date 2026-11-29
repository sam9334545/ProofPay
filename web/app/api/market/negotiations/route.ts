import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { listNegotiations, startNegotiation } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const list = await run(false, (db) => listNegotiations(db, s));
  return NextResponse.json({ negotiations: list });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 2000);
  if (!body) return bad("That request was not valid.");
  const res = await run(true, (db, now) =>
    startNegotiation(db, s, { agentId: String(body.agentId ?? ""), task: String(body.task ?? ""), ceiling: Number(body.ceiling), minTrust: body.minTrust === undefined ? undefined : Number(body.minTrust) }, now)
  );
  return reply(res);
}
