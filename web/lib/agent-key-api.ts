import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "@/lib/auth";
import type { Db, OwnedAgent } from "@/lib/market-store";
import { allow } from "@/lib/rate-limit";
import { agentForKey } from "@/lib/market-ops";
import { run } from "@/lib/market-api";
import { sha256 } from "@/lib/hashchain-sync";

/** Routes for outside agent programs. The bearer key identifies one agent; it can never act as the owner. */
export async function withAgentKey<T>(req: NextRequest, write: boolean, fn: (db: Db, now: number, agent: OwnedAgent, as: Session) => T | Promise<T>): Promise<T | NextResponse> {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!key) return NextResponse.json({ error: "Send your agent key as: Authorization: Bearer pp_agent_..." }, { status: 401 });
  if (!allow(`agentkey:${sha256(key).slice(0, 16)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests. Slow down for a moment." }, { status: 429 });
  const out = await run(write, async (db, now) => {
    const agent = agentForKey(db, key, now);
    if (!agent) return null;
    return fn(db, now, agent, { address: agent.owner, role: "owner" });
  });
  return out === null ? NextResponse.json({ error: "That agent key is not valid, or the agent has been stopped." }, { status: 401 }) : (out as T);
}
