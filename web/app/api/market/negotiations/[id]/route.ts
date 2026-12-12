import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { answerNegotiation, cancelNegotiation, getNegotiation, saveNarration, vendorDecide } from "@/lib/market-ops";
import { narrate } from "@/lib/negotiate-say";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  return reply(await run(false, (db) => getNegotiation(db, s, id.slice(0, 40))));
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const body = await readJson(req, 3000);
  const action = body?.action;
  if (action === "cancel" && s.role === "owner") return reply(await run(true, (db) => cancelNegotiation(db, s, id.slice(0, 40))));
  if ((action === "approve" || action === "decline") && s.role === "vendor") return reply(await run(true, (db, now) => vendorDecide(db, s, id.slice(0, 40), action, now)));
  if (action === "answer" && s.role === "owner") return reply(await run(true, (db, now) => answerNegotiation(db, s, id.slice(0, 40), body?.answers, now)));
  if (action === "narrate" && s.role === "owner") {
    // The wording is written outside the database lock, then saved. It never changes a price.
    const current = await run(false, (db) => getNegotiation(db, s, id.slice(0, 40)));
    if (!current.ok) return reply(current);
    if (current.data.threads.some((t) => t.rounds.some((r) => r.say))) return reply(current);
    const lines = await narrate(current.data);
    return reply(await run(true, (db, now) => saveNarration(db, s, id.slice(0, 40), lines, now)));
  }
  return bad("That action is not valid.");
}
