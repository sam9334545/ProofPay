import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { cleanCriteriaNotes, runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { bad, readJson } from "@/lib/market-api";
import { actOnOrder, enrichOrderAsync, processAnchorQueue, proposeOrder } from "@/lib/market-ops";

export async function POST(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const body = await readJson(req, 6000);
  if (!body || typeof body.serviceId !== "string") {
    return bad("serviceId is required.");
  }

  const autoFund = body.autoFund !== false;

  // Stage 1: Propose order under the agent's authenticated ID (caller cannot spoof another agentId).
  const created = await runWithDbAndAnchor(true, (db, now) => {
    const agent = db.agents.find((a) => a.id === auth.agentId && a.owner === auth.owner);
    if (!agent) return { ok: false as const, status: 404, error: "Agent not found." };
    const res = proposeOrder(
      db,
      auth.session,
      {
        agentId: auth.agentId,
        serviceId: body.serviceId as string,
        amount: Number(body.amount),
        task: typeof body.task === "string" ? body.task : "",
        criteria: cleanCriteriaNotes(body.criteria as Record<string, unknown> | undefined),
        negotiationId: typeof body.negotiationId === "string" ? body.negotiationId : undefined,
      },
      now
    );
    if (!res.ok) return { ok: false as const, status: res.status, error: res.error };
    return { ok: true as const, orderId: res.data.id, agentMode: agent.mode };
  });

  if (!created.ok) return bad(created.error, created.status);

  // Stage 2: Enrich with AI Scope-Drift Advisory, Agent PurchaseIntent signature, and Guardian Attestation.
  const order = await runWithDbAndAnchor(true, async (db, now) => {
    const o = db.orders.find((x) => x.id === created.orderId);
    if (!o) return null;
    await enrichOrderAsync(db, auth.owner, o, now);
    return structuredClone(o);
  });

  if (!order) return bad("Order disappeared before enrichment.", 500);

  if (order.status === "BLOCKED" || order.verdict.decision === "BLOCK") {
    return NextResponse.json(
      {
        funded: false,
        blocked: true,
        error: order.verdict.reasons[0] ?? "Blocked by ProofPay Guardian.",
        order,
      },
      { status: 409, headers: { "cache-control": "no-store" } }
    );
  }

  const canAutoFund = created.agentMode !== "ask_owner" && order.verdict.decision === "APPROVE" && autoFund;
  if (!canAutoFund) {
    return NextResponse.json(
      {
        funded: false,
        blocked: false,
        requiresOwnerConfirm: true,
        reason: order.verdict.reasons[0] ?? "Waiting for owner confirmation to fund escrow.",
        order,
      },
      { status: 202, headers: { "cache-control": "no-store" } }
    );
  }

  // Stage 3: Autonomous funding (re-runs Guardian inside actOnOrder; refuses REVIEW/BLOCK) + non-blocking 3-stage AnchorLog.
  const funded = await runWithDbAndAnchor(true, (db, now) => actOnOrder(db, auth.session, order.id, "fund", {}, now));
  if (!funded.ok) {
    return NextResponse.json(
      { funded: false, blocked: true, error: funded.error, order },
      { status: funded.status, headers: { "cache-control": "no-store" } }
    );
  }

  await processAnchorQueue(order.id).catch(() => undefined);
  const latest = await runWithDbAndAnchor(false, (db) => {
    const o = db.orders.find((x) => x.id === order.id);
    return o ? structuredClone(o) : null;
  });

  return NextResponse.json(
    { funded: true, blocked: false, order: latest ?? funded.data },
    { status: 201, headers: { "cache-control": "no-store" } }
  );
}
