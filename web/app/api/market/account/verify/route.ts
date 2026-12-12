import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, needAccount, readJson, run } from "@/lib/market-api";
import { checkBusiness } from "@/lib/verify-business";

/** A seller submits business details; well-formed and consistent details earn the badge. */
export async function POST(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  if (!body) return bad("Send your business details.");
  const checked = checkBusiness(body);
  if (!checked.ok) return bad(checked.error);
  const out = await run(true, (db, now) => {
    const acc = needAccount(db, s);
    if (acc instanceof NextResponse) return acc;
    acc.verification = { ...checked.details, at: now };
    return { ok: true };
  });
  if (out instanceof NextResponse) return out;
  return NextResponse.json(out);
}
