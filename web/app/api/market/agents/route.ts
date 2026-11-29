import { NextResponse, type NextRequest } from "next/server";
import { isCategory, type Draft } from "@/lib/agents";
import { authed, bad, needAccount, readJson, reply, run } from "@/lib/market-api";
import { addAgent, importAgents, listAgents, resetAgents, revokeAgent } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  return NextResponse.json({ agents: await run(false, (db) => listAgents(db, s.address)) });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  const d = (body?.draft ?? null) as Partial<Draft> | null;
  if (!d || !isCategory(d.category)) return bad("That agent was not valid.");
  const draft: Draft = { task: String(d.task ?? ""), category: d.category, budget: Number(d.budget), parentId: typeof d.parentId === "string" ? d.parentId : null, ttlHours: Number(d.ttlHours), policy: d.policy };
  const via = body?.via === "voice" ? "voice" : "manual";
  const out = await run(true, (db, now) => {
    const acc = needAccount(db, s);
    if (acc instanceof NextResponse) return acc;
    return addAgent(db, s.address, draft, via, now);
  });
  return out instanceof NextResponse ? out : reply(out);
}

export async function PATCH(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 1000);
  if (!body || typeof body.id !== "string") return bad("Say which agent to revoke.");
  const id = body.id;
  return reply(await run(true, (db) => revokeAgent(db, s.address, id)), (agents) => ({ agents }));
}

/** One-time import of agents that were saved in this browser before the server kept them. */
export async function PUT(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 60_000);
  if (!body) return bad("That request was not valid.");
  return reply(await run(true, (db, now) => importAgents(db, s.address, body.agents, now)), (agents) => ({ agents }));
}

export async function DELETE(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  return reply(await run(true, (db) => resetAgents(db, s.address)), (agents) => ({ agents }));
}
