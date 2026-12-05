import { NextResponse, type NextRequest } from "next/server";
import { endSession, readSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const session = await readSession(req);
  return NextResponse.json({ address: session?.address ?? null, role: session?.role ?? null });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  endSession(res);
  return res;
}
