import { NextResponse, type NextRequest } from "next/server";
import { vendorAgentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { bad, readJson } from "@/lib/market-api";
import { getAccount, listServices, saveService } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const auth = await vendorAgentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const services = await runWithDbAndAnchor(false, (db) => listServices(db, { vendor: auth.vendor }));
  return NextResponse.json({ services }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const auth = await vendorAgentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const body = await readJson(req, 4000);
  if (!body) return bad("Invalid request payload.");

  const out = await runWithDbAndAnchor(true, (db, now) => {
    const acc = getAccount(db, auth.session);
    if (!acc) return { ok: false as const, status: 403, error: "Vendor account not found." };
    return saveService(
      db,
      acc,
      {
        id: typeof body.id === "string" ? body.id : undefined,
        title: String(body.title ?? ""),
        description: String(body.description ?? ""),
        category: String(body.category ?? ""),
        price: Number(body.price),
        turnaroundHours: Number(body.turnaroundHours ?? 12),
        active: body.active !== false,
        agentBacked: body.agentBacked !== false,
        floorPrice: body.floorPrice === null || body.floorPrice === undefined || body.floorPrice === "" ? null : Number(body.floorPrice),
        autoNegotiate: body.autoNegotiate !== false,
        questions: Array.isArray(body.questions) ? body.questions.slice(0, 2) : [],
      },
      now
    );
  });

  if (!out.ok) return bad(out.error, out.status);
  return NextResponse.json(out.data, { headers: { "cache-control": "no-store" } });
}
