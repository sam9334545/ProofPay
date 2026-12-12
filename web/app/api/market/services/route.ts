import { NextResponse, type NextRequest } from "next/server";
import { authed, bad, needAccount, readJson, reply, run } from "@/lib/market-api";
import { listServices, publicService, saveService } from "@/lib/market-ops";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const url = new URL(req.url);
  const category = url.searchParams.get("category") ?? undefined;
  const mine = url.searchParams.get("mine") === "1" && s.role === "vendor";
  const services = await run(false, (db) => listServices(db, { category, vendor: mine ? s.address : undefined }));
  // Owners only see open listings; a vendor sees all of their own.
  return NextResponse.json({ services: (mine ? services : services.filter((x) => x.active && x.vendor !== s.address)).map((x) => publicService(x, s.address)) });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "vendor");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  if (!body) return bad("That request was not valid.");
  const out = await run(true, (db, now) => {
    const acc = needAccount(db, s);
    if (acc instanceof NextResponse) return acc;
    return saveService(
      db,
      acc,
      {
        id: typeof body.id === "string" ? body.id : undefined,
        title: String(body.title ?? ""),
        description: String(body.description ?? ""),
        category: String(body.category ?? ""),
        price: Number(body.price),
        agent: body.agent,
        turnaroundHours: Number(body.turnaroundHours),
        active: body.active !== false,
        ...(body.agentBacked !== undefined ? { agentBacked: body.agentBacked === true } : {}),
        floorPrice: body.floorPrice === null || body.floorPrice === undefined || body.floorPrice === "" ? null : Number(body.floorPrice),
        autoNegotiate: body.autoNegotiate !== false,
        questions: Array.isArray(body.questions) ? body.questions.slice(0, 2) : [],
      },
      now
    );
  });
  return out instanceof NextResponse ? out : reply(out);
}
