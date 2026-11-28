import { NextResponse, type NextRequest } from "next/server";
import { issueDemoSession } from "@/lib/auth";
import { allow, clientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  if (!allow(`demo:${clientIp(req)}`, 10, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many demo sign-ins. Try again in a few minutes." }, { status: 429 });
  }
  try {
    const res = NextResponse.json({});
    const address = await issueDemoSession(res);
    return NextResponse.json({ address }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Demo sign-in failed." }, { status: 500 });
  }
}
