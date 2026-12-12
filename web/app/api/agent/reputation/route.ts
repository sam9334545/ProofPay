import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { computeContextualReputation } from "@/lib/reputation";

export async function GET(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const address = url.searchParams.get("address")?.toLowerCase().trim();
  const category = url.searchParams.get("category")?.trim();

  const data = await runWithDbAndAnchor(false, (db) => {
    const rep = computeContextualReputation(db, auth.owner);
    if (!address) return rep;
    const vendor = rep.vendors.find((v) => v.vendor === address) ?? null;
    const filteredCategories = vendor && category ? vendor.categories.filter((c) => c.category === category) : vendor?.categories ?? [];
    return {
      address,
      vendor: vendor ? { ...vendor, categories: filteredCategories } : null,
      note: vendor ? undefined : "No history for this counterparty.",
    };
  });

  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
