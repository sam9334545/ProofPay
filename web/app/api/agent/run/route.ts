import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { executeAutonomousAgentRun } from "@/lib/agent-runner";
import { readJson } from "@/lib/market-api";

export async function POST(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await readJson(req, 4000)) ?? {};
  const result = await executeAutonomousAgentRun(auth.agentId, auth.owner, {
    goal: typeof body.goal === "string" ? body.goal : undefined,
    maxPrice: body.maxPrice !== undefined ? Number(body.maxPrice) : undefined,
    preferredCategory: typeof body.preferredCategory === "string" ? body.preferredCategory : undefined,
    autoFund: body.autoFund !== false,
    negotiateFirst: body.negotiateFirst !== false,
    dryRun: body.dryRun === true,
  });

  if (result.outcome === "PRECHECK_FAILED") {
    return NextResponse.json(result, { status: 409, headers: { "cache-control": "no-store" } });
  }
  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
}
