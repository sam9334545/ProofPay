import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn, isRole } from "@/lib/auth";
import { allowDb, clientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  if (!(await allowDb(`verify:${clientIp(req)}`, 60, 60_000))) return NextResponse.json({ error: "Too many sign-in attempts. Wait a minute." }, { status: 429 });
  try {
    const { signature, role } = (await req.json()) as { signature?: string; role?: string };
    const res = NextResponse.json({});
    const address = await completeSignIn(req, res, signature ?? "", isRole(role) ? role : "owner");
    if (!address) return NextResponse.json({ error: "Signature did not match." }, { status: 401 });
    return NextResponse.json({ address }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Sign-in failed." }, { status: 400 });
  }
}
