import { NextResponse, type NextRequest } from "next/server";
import { decide } from "@/lib/agent-brain";
import { cleanText } from "@/lib/agents";
import { authed, bad, readJson, run } from "@/lib/market-api";
import { enrichOrderAsync, placeAgentOrder, shopContext } from "@/lib/market-ops";
import { allow } from "@/lib/rate-limit";

/** The agent looks at the marketplace, picks one listing itself, and proposes the purchase. The Guardian then checks it. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  if (!allow(`shop:${s.address}`, 20, 60_000)) return bad("The agent needs a moment. Try again shortly.", 429);
  const { id } = await ctx.params;
  const body = await readJson(req, 2000);
  const job = cleanText(String(body?.job ?? ""), 160);

  const seen = await run(false, (db, now) => shopContext(db, s, id, now, job));
  if (!seen.ok) return bad(seen.error, seen.status);
  const choice = await decide(seen.data.agent, seen.data.free, seen.data.results, job || seen.data.agent.task);
  if (!choice) return NextResponse.json({ order: null, message: "I looked, but nothing in the marketplace fits my job and my free budget right now." });

  const res = await run(true, async (db, now) => {
    const r = placeAgentOrder(db, s, id, { ...choice, via: "dashboard" }, now);
    if (r.ok) await enrichOrderAsync(db, s.address, r.data, now);
    return r;
  });
  if (!res.ok) return bad(res.error, res.status);
  return NextResponse.json({ order: res.data, decision: choice });
}
