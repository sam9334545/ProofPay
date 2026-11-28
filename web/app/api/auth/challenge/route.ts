import { NextResponse, type NextRequest } from "next/server";
import { issueChallenge } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { address } = (await req.json()) as { address?: string };
    const res = NextResponse.json({});
    const message = await issueChallenge(res, req, address ?? "");
    return NextResponse.json({ message }, { headers: res.headers });
  } catch {
    return NextResponse.json({ error: "Could not start sign-in." }, { status: 400 });
  }
}
