import { NextResponse, type NextRequest } from "next/server";
import { replayTimeMachine } from "@/lib/advanced-features";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 2000);
  if (!body) return bad("Invalid Time Machine request.");
  const atTime = Number(body.atTime);
  const agentId = String(body.agentId ?? "");
  const serviceId = String(body.serviceId ?? "");
  const amount = Number(body.amount);
  const task = typeof body.task === "string" ? body.task : undefined;

  const res = await run(false, (db, now) => replayTimeMachine(db, s.address, { atTime, agentId, serviceId, amount, task }, now));
  return reply(res);
}
