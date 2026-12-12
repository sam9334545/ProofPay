import { NextResponse, type NextRequest } from "next/server";
import { createDatasetShare, listOwnerOrVendorDatasets } from "@/lib/advanced-features";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { linkToLedger } from "@/lib/hashchain-sync";
import { makeEvent, type Order } from "@/lib/market";
import { bad, readJson } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const datasets = await runWithDbAndAnchor(false, (db) =>
    listOwnerOrVendorDatasets(db, auth.owner, "owner").filter((d) => d.agentId === auth.agentId)
  );
  return NextResponse.json({ datasets }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const body = await readJson(req, 60_000);
  if (!body) return bad("Invalid dataset request.");

  const res = await runWithDbAndAnchor(true, (db, now) => {
    const logEv = (o: Order, type: string, payload: Record<string, string | number | boolean | null>) => {
      const prev = [...db.events].reverse().find((e) => e.orderId === o.id);
      const e = makeEvent(prev, o.id, type, "owner", payload, now);
      db.ledger = linkToLedger(e, db.ledger);
      db.events.push(e);
      o.headHash = e.hash;
      o.eventCount = e.seq;
    };
    return createDatasetShare(
      db,
      auth.owner,
      {
        agentId: auth.agentId,
        vendor: typeof body.vendor === "string" ? body.vendor : undefined,
        orderId: typeof body.orderId === "string" ? body.orderId : undefined,
        title: typeof body.title === "string" ? body.title : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        fieldsAllowed: body.fieldsAllowed,
        content: typeof body.content === "string" ? body.content : undefined,
      },
      now,
      logEv
    );
  });

  if (!res.ok) return bad(res.error, res.status);
  return NextResponse.json(res.data, { headers: { "cache-control": "no-store" } });
}
