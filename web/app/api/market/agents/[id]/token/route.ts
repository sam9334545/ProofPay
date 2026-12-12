import { NextResponse, type NextRequest } from "next/server";
import { getAgentTokenMeta, mintAgentToken, revokeAgentToken } from "@/lib/agent-auth";
import { authed, bad, readJson, run } from "@/lib/market-api";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const meta = await run(false, (db) => getAgentTokenMeta(db, s.address, id.slice(0, 40)));
  return NextResponse.json(meta, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const body = (await readJson(req, 1000)) ?? {};
  const res = await run(true, (db, now) =>
    mintAgentToken(db, s.address, id.slice(0, 40), typeof body.label === "string" ? body.label : undefined, now)
  );
  if (!res.ok) return bad(res.error, res.status);
  return NextResponse.json(res.data, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const revoked = await run(true, (db, now) => revokeAgentToken(db, s.address, id.slice(0, 40), now));
  if (!revoked) return bad("No active API token found for this agent.", 404);
  return NextResponse.json({ ok: true, active: false }, { headers: { "cache-control": "no-store" } });
}
