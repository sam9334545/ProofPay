import { NextResponse, type NextRequest } from "next/server";
import { isRole, switchRole } from "@/lib/auth";
import { allow } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const { role } = (await req.json()) as { role?: string };
    if (!isRole(role)) return NextResponse.json({ error: "Pick owner or vendor." }, { status: 400 });
    const res = NextResponse.json({});
    // Throttle by cookie holder; switching is cheap but should not be hammered.
    const address = await switchRole(req, res, role);
    if (!address) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    if (!allow(`switch:${address}`, 30, 60_000)) return NextResponse.json({ error: "Too many switches. Wait a moment." }, { status: 429 });
    return NextResponse.json({ role }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Could not switch." }, { status: 400 });
  }
}
