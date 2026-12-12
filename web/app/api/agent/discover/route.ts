import { NextResponse, type NextRequest } from "next/server";
import { remaining } from "@/lib/agents";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { ownerAgents, searchMarket } from "@/lib/market-ops";
import { computeContextualReputation } from "@/lib/reputation";

export async function GET(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const category = url.searchParams.get("category") ?? undefined;
  const q = url.searchParams.get("q") ?? "";
  const min = url.searchParams.get("min") ?? undefined;
  const max = url.searchParams.get("max") ?? undefined;
  const maxHours = url.searchParams.get("maxHours") ?? undefined;
  const sort = url.searchParams.get("sort") ?? "trusted";

  const out = await runWithDbAndAnchor(false, (db, now) => {
    const mine = ownerAgents(db, auth.owner);
    const agent = mine.find((a) => a.id === auth.agentId);
    const left = agent ? remaining(mine, agent) : 0;
    const searchRes = searchMarket(db, auth.session, { q, category, min, max, maxHours, sort }, now);
    const rep = computeContextualReputation(db, auth.owner);

    const services = searchRes.results.map((r) => {
      const vendorRep = rep.vendors.find((v) => v.vendor === r.service.vendor);
      const catStats = vendorRep?.categories.find((c) => c.category === r.service.category) ?? null;
      const withinCategory = agent ? r.service.category === agent.category : true;
      const withinBudget = r.service.price <= left;
      const withinCap = agent?.policy?.perTxCap === undefined || r.service.price <= agent.policy.perTxCap;
      const withinAllowlist = !agent?.policy?.vendors?.length || agent.policy.vendors.includes(r.service.vendor.toLowerCase());
      return {
        service: r.service,
        score: r.score,
        badge: r.badge,
        reputation: catStats,
        withinMandate: withinCategory && withinBudget && withinCap && withinAllowlist,
      };
    });

    return {
      total: services.length,
      relatedCategories: searchRes.related,
      remainingBudget: left,
      services,
    };
  });

  return NextResponse.json(out, { headers: { "cache-control": "no-store" } });
}
