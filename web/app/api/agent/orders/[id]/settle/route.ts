import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { agentVerifyAndSettleOrder } from "@/lib/agent-runner";
import { bad } from "@/lib/market-api";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const res = await agentVerifyAndSettleOrder(auth.agentId, auth.owner, id.slice(0, 40));
  if (!res.ok) return bad(res.error, res.status);
  return NextResponse.json(res, { headers: { "cache-control": "no-store" } });
}
