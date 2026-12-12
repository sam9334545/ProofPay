import { NextResponse, type NextRequest } from "next/server";
import { normalizeCategory, type Draft } from "@/lib/agents";
import { AgentKeySecretError } from "@/lib/key-vault";
import { authed, bad, needAccount, readJson, reply, run } from "@/lib/market-api";
import { addAgent, importAgents, listAgents, resetAgents, revokeAgent, suspendOrResumeAgent } from "@/lib/market-ops";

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
  const category = normalizeCategory(d?.category);
  if (!d || !category) return bad("That agent was not valid.");
  const draft: Draft = {
    ...(typeof d.name === "string" && d.name.trim() ? { name: d.name } : {}),
    task: String(d.task ?? ""),
    category,
    budget: Number(d.budget),
    parentId: typeof d.parentId === "string" ? d.parentId : null,
    ttlHours: Number(d.ttlHours),
    policy: d.policy,
    ...(d.mode === "ask_owner" || d.mode === "autonomous" ? { mode: d.mode } : {}),
  };
  const via = body?.via === "voice" ? "voice" : "manual";
  try {
    const out = await run(true, (db, now) => {
      const acc = needAccount(db, s);
      if (acc instanceof NextResponse) return acc;
      return addAgent(db, s.address, draft, via, now);
    });
    return out instanceof NextResponse ? out : reply(out);
  } catch (err) {
    if (err instanceof AgentKeySecretError) {
      return bad("Server configuration error: AGENT_KEY_SECRET is missing or too short on this deployment.", 503);
    }
    throw err;
  }
}

export async function PATCH(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 1000);
  if (!body || typeof body.id !== "string") return bad("Say which agent to update.");
  const id = body.id;
  const action = body.action === "suspend" || body.action === "resume" ? body.action : "revoke";
  const reason = typeof body.reason === "string" ? body.reason : undefined;
  return reply(
    await run(true, (db, now) =>
      action === "revoke" ? revokeAgent(db, s.address, id, now) : suspendOrResumeAgent(db, s.address, id, action, reason, now)
    ),
    (agents) => ({ agents })
  );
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
