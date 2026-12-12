import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { executeWholeJob } from "@/lib/agent-orchestrator";
import { authed, bad, readJson, run } from "@/lib/market-api";
import { allowDb } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ id: string }> };

/** Give an agent a whole job. It hires its own helpers inside its signed limits and reports back. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  if (!(await allowDb(`job:${s.address}`, 20, 60 * 60_000))) return bad("Too many jobs in a short time. Wait a moment.", 429);
  const { id } = await params;
  const body = await readJson(req, 160_000);
  if (!body || typeof body.job !== "string") return bad("Tell the agent what the job is.");
  const file = body.file && typeof body.file === "object" ? (body.file as { name?: unknown; text?: unknown }) : undefined;
  const out = await executeWholeJob(id.slice(0, 40), s.address, body.job, {
    file,
    links: body.links,
    brief: body.brief,
    vendor: body.vendor,
    noFile: body.noFile === true,
    noInput: body.noInput === true,
    single: body.single === true,
    review: body.review === true,
  });
  if ("error" in out) return bad(out.error, out.status);
  // Kept so the owner can come back to it under "Processing".
  if ("parts" in out) {
    await run(true, (db, now) => {
      const mine = (db.jobs ??= []).filter((j) => j.owner === s.address);
      if (mine.length >= 30) db.jobs = db.jobs!.filter((j) => j.id !== mine[0].id);
      db.jobs!.push({ id: `jb_${randomUUID().slice(0, 10)}`, owner: s.address, at: now, budget: out.budget.agentBudget, result: out });
    });
  }
  return NextResponse.json(out, { headers: { "cache-control": "no-store" } });
}
