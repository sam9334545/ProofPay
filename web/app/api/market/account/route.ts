import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { createAccount, deleteAccount, getAccount, updateAccount } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { account, other } = await run(false, (db) => ({
    account: getAccount(db, s),
    other: db.accounts.find((a) => a.address === s.address && a.role !== s.role) ?? null,
  }));
  return NextResponse.json({ account, other, role: s.role, address: s.address });
}

export async function POST(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  if (!body) return bad("That request was not valid.");
  const res = await run(true, (db, now) =>
    createAccount(db, s, { org: String(body.org ?? ""), contact: String(body.contact ?? ""), gst: String(body.gst ?? ""), category: String(body.category ?? "") }, now)
  );
  return reply(res);
}

export async function PATCH(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  if (!body) return bad("That request was not valid.");
  const res = await run(true, (db) =>
    updateAccount(db, s, { org: String(body.org ?? ""), contact: String(body.contact ?? ""), gst: String(body.gst ?? ""), category: String(body.category ?? "") })
  );
  return reply(res);
}

export async function DELETE(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 1000);
  // Typing the word is the "are you sure": it stops an accidental click or a stray request.
  if (body?.confirm !== "DELETE") return bad("Type DELETE to confirm.");
  return reply(await run(true, (db) => deleteAccount(db, s)));
}
