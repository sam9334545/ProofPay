import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { signingRequest, submitSignature } from "@/lib/market-ops";

type Ctx = { params: Promise<{ id: string }> };

/** Step 1: get the exact typed data to sign. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  return reply(await run(true, (db, now) => signingRequest(db, s, id.slice(0, 40), now)));
}

/** Step 2: send back the wallet's signature. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const body = await readJson(req, 2000);
  if (!body || typeof body.signature !== "string") return bad("Send the signature from your wallet.");
  const signature = body.signature;
  return reply(await run(true, (db, now) => submitSignature(db, s, id.slice(0, 40), signature, now)));
}
