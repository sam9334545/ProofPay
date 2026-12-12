import { NextResponse, type NextRequest } from "next/server";
import { getVendorTokenMeta, mintVendorToken, revokeVendorToken } from "@/lib/agent-auth";
import { authed, bad, readJson, run } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  const meta = await run(false, (db) => getVendorTokenMeta(db, s.address));
  return NextResponse.json(meta, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  const body = (await readJson(req, 1000)) ?? {};
  const res = await run(true, (db, now) =>
    mintVendorToken(db, s.address, typeof body.label === "string" ? body.label : undefined, now)
  );
  if (!res.ok) return bad(res.error, res.status);
  return NextResponse.json(res.data, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  const revoked = await run(true, (db, now) => revokeVendorToken(db, s.address, now));
  if (!revoked) return bad("No active seller agent token found.", 404);
  return NextResponse.json({ ok: true, active: false }, { headers: { "cache-control": "no-store" } });
}
