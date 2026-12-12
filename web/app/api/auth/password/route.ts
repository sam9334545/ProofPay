import { NextResponse, type NextRequest } from "next/server";
import { run } from "@/lib/market-api";
import { cleanId, passwordLogin } from "@/lib/password-login";
import { allowDb, clientIp } from "@/lib/rate-limit";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Checks an ID and password and hands the browser that account's test wallet, which then signs in as usual. */
export async function POST(req: NextRequest) {
  if (!(await allowDb(`pw:${clientIp(req)}`, 30, 10 * 60_000))) return bad("Too many tries. Wait a few minutes.", 429);
  const body = (await req.json().catch(() => null)) as { mode?: string; username?: string; password?: string } | null;
  if (!body) return bad("Send your ID and password.");
  // Also limit guesses against one ID, whichever computer they come from.
  if (!(await allowDb(`pwid:${cleanId(body.username)}`, 10, 10 * 60_000))) return bad("Too many tries for this ID. Wait a few minutes.", 429);
  const out = await run(true, (db, now) => passwordLogin(db, body.mode === "signup" ? "signup" : "login", body.username, body.password, now));
  if (out instanceof NextResponse) return out;
  if (!out.ok) return bad(out.error, out.status);
  return NextResponse.json({ key: out.key }, { headers: { "cache-control": "no-store" } });
}
