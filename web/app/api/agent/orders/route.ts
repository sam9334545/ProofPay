import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";

export async function GET(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const orderId = new URL(req.url).searchParams.get("orderId")?.trim();
  const orders = await runWithDbAndAnchor(false, (db) => {
    const mine = db.orders
      .filter((o) => o.owner === auth.owner && o.agentId === auth.agentId)
      .sort((a, b) => b.createdAt - a.createdAt);
    return orderId ? mine.filter((o) => o.id === orderId) : mine;
  });

  return NextResponse.json({ orders }, { headers: { "cache-control": "no-store" } });
}
