import { NextResponse, type NextRequest } from "next/server";
import { CURRENCY, depthOf, isExpired, remaining } from "@/lib/agents";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { ownerAgents } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const data = await runWithDbAndAnchor(false, (db, now) => {
    const mine = ownerAgents(db, auth.owner);
    const agent = mine.find((a) => a.id === auth.agentId);
    if (!agent) return null;
    const left = remaining(mine, agent);
    return {
      agentId: agent.id,
      name: agent.name,
      role: "buyer_agent" as const,
      mode: agent.mode === "ask_owner" ? "ask_owner" : "autonomous",
      status: agent.status,
      expired: isExpired(agent, now),
      killSwitchPaused: !!db.killSwitch?.[auth.owner]?.paused,
      signed: !!agent.capsule,
      capsuleHash: agent.capsule?.hash ?? null,
      agentWallet: agent.agentWallet ?? null,
      currency: CURRENCY,
      category: agent.category,
      task: agent.task,
      depth: depthOf(mine, agent.id),
      budget: agent.budget,
      spent: agent.spent ?? 0,
      remainingBudget: left,
      policy: agent.policy ?? {},
      expiresAt: agent.expiresAt,
      owner: `${auth.owner.slice(0, 6)}…${auth.owner.slice(-4)}`,
    };
  });

  if (!data) return NextResponse.json({ error: "Agent not found." }, { status: 404 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
