import { NextResponse, type NextRequest } from "next/server";
import { withAgentKey } from "@/lib/agent-key-api";
import { remaining } from "@/lib/agents";
import { categoryLabel } from "@/lib/agents";

/** Who am I and what may I still spend? */
export async function GET(req: NextRequest) {
  const r = await withAgentKey(req, false, (db, now, agent) => {
    const mine = db.agents.filter((a) => a.owner === agent.owner);
    return NextResponse.json({
      id: agent.id,
      name: agent.name,
      mission: agent.task,
      category: agent.category,
      categoryLabel: categoryLabel(agent.category),
      budget: agent.budget,
      freeBudget: remaining(mine, agent),
      expiresAt: agent.expiresAt,
      signed: !!agent.capsule,
      now,
    });
  });
  return r;
}
