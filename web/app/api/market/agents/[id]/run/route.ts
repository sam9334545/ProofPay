import { NextResponse, type NextRequest } from "next/server";
import { executeAutonomousAgentRun } from "@/lib/agent-runner";
import { authed, bad, readJson } from "@/lib/market-api";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const body = await readJson(req, 4000);
  if (!body) return bad("Invalid request payload.");

  const result = await executeAutonomousAgentRun(id.slice(0, 40), s.address, {
    goal: typeof body.goal === "string" ? body.goal : undefined,
    maxPrice: body.maxPrice !== undefined ? Number(body.maxPrice) : undefined,
    preferredCategory: typeof body.preferredCategory === "string" ? body.preferredCategory : undefined,
    autoFund: body.autoFund !== false,
    negotiateFirst: body.negotiateFirst !== false,
    dryRun: body.dryRun === true,
  });

  const status = result.outcome === "PRECHECK_FAILED" ? 409 : 200;
  return NextResponse.json(result, { status, headers: { "cache-control": "no-store" } });
}
