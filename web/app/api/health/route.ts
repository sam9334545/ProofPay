import { NextResponse } from "next/server";
import { storeHealth } from "@/lib/market-store";

/** Is the database reachable? Safe to expose: it says nothing about the data. */
export async function GET() {
  const h = await storeHealth();
  return NextResponse.json(h, { status: h.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
