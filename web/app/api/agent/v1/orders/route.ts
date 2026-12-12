import { NextResponse, type NextRequest } from "next/server";
import { withAgentKey } from "@/lib/agent-key-api";
import { cleanText } from "@/lib/agents";
import { readJson } from "@/lib/market-api";
import { enrichOrderAsync, placeAgentOrder } from "@/lib/market-ops";

/**
 * The agent proposes a purchase: { serviceId, amount?, task?, reason? }. The Guardian checks it against the limits the
 * owner signed. An allowed purchase waits for the owner to lock the money. A purchase outside the limits is blocked.
 */
export async function POST(req: NextRequest) {
  const body = await readJson(req, 4000);
  if (!body) return NextResponse.json({ error: "That request was not valid." }, { status: 400 });
  return withAgentKey(req, true, async (db, now, agent, as) => {
    const svc = db.services.find((x) => x.id === String(body.serviceId ?? "") && x.active);
    if (!svc) return NextResponse.json({ error: "That service does not exist." }, { status: 404 });
    const amount = body.amount === undefined ? svc.price : Number(body.amount);
    const r = placeAgentOrder(db, as, agent.id, { serviceId: svc.id, amount, task: cleanText(String(body.task ?? ""), 200) || svc.title, reason: cleanText(String(body.reason ?? "decided by an outside agent"), 240), source: "api", via: "api" }, now);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    await enrichOrderAsync(db, as.address, r.data, now);
    const o = r.data;
    return NextResponse.json({ id: o.id, status: o.status, decision: o.verdict.decision, reasons: o.verdict.reasons, amount: o.amount }, { status: 201 });
  });
}
