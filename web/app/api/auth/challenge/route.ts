import { NextResponse, type NextRequest } from "next/server";
import { issueChallenge } from "@/lib/auth";
import { allowDb, clientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  if (!(await allowDb(`challenge:${clientIp(req)}`, 120, 60_000))) return NextResponse.json({ error: "Too many sign-in attempts. Wait a minute." }, { status: 429 });
  try {
    const { address } = (await req.json()) as { address?: string };
    const res = NextResponse.json({});
    const message = await issueChallenge(res, req, address ?? "");
    return NextResponse.json({ message }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Could not start sign-in." }, { status: 400 });
  }
}
