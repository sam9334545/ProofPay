import { NextResponse, type NextRequest } from "next/server";
import { authed, reply, run } from "@/lib/market-api";
import { mintAgentKey } from "@/lib/market-ops";

/** Gives an outside agent program its own key. The key is returned once and only its hash is kept. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await ctx.params;
  return reply(await run(true, (db, now) => mintAgentKey(db, s, id, now)));
}
