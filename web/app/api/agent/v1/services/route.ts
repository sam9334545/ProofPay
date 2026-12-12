import { NextResponse, type NextRequest } from "next/server";
import { withAgentKey } from "@/lib/agent-key-api";
import { parseSearch, publicService, vendorBadges } from "@/lib/market-ops";
import { remaining } from "@/lib/agents";
import { searchServices } from "@/lib/search";

/** Browse what vendors sell. Optional ?q=words to search. Only listings that fit this agent's category and free budget. */
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return withAgentKey(req, false, (db, _now, agent, as) => {
    const free = remaining(db.agents.filter((a) => a.owner === agent.owner), agent);
    const pool = db.services.filter((x) => x.vendor !== as.address && x.active);
    const results = searchServices(pool, vendorBadges(db), parseSearch({ q: q || agent.task, category: agent.category, max: free }));
    return NextResponse.json({
      freeBudget: free,
      services: results.slice(0, 20).map((r) => ({ ...publicService(r.service, as.address), score: r.score, track: r.badge })),
    });
  });
}
