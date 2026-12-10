import { NextResponse, type NextRequest } from "next/server";
import { isRole, readSession, switchRole } from "@/lib/auth";
import { allowDb } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const { role } = (await req.json()) as { role?: string };
    if (!isRole(role)) return NextResponse.json({ error: "Pick owner or vendor." }, { status: 400 });
    const session = await readSession(req);
    if (!session) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    if (!(await allowDb(`switch:${session.address}`, 30, 60_000))) {
      return NextResponse.json({ error: "Too many switches. Wait a moment." }, { status: 429 });
    }
    const res = NextResponse.json({});
    const address = await switchRole(req, res, role);
    if (!address) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    return NextResponse.json({ role }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Could not switch." }, { status: 400 });
  }
}
