import { NextResponse, type NextRequest } from "next/server";
import { endSession, readSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  return NextResponse.json({ address: await readSession(req) });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  endSession(res);
  return res;
}
