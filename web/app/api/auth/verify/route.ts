import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { signature } = (await req.json()) as { signature?: string };
    const res = NextResponse.json({});
    const address = await completeSignIn(req, res, signature ?? "");
    if (!address) return NextResponse.json({ error: "Signature did not match." }, { status: 401 });
    return NextResponse.json({ address }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Sign-in failed." }, { status: 400 });
  }
}
