import { NextResponse, type NextRequest } from "next/server";
import { createDatasetShare, listOwnerOrVendorDatasets, revokeDatasetShare } from "@/lib/advanced-features";
import { makeEvent, type Order } from "@/lib/market";
import { linkToLedger } from "@/lib/hashchain-sync";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const datasets = await run(false, (db) => listOwnerOrVendorDatasets(db, s.address, s.role));
  return NextResponse.json({ datasets });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 60_000);
  if (!body) return bad("Invalid dataset request.");

  const res = await run(true, (db, now) => {
    const logEv = (o: Order, type: string, payload: Record<string, string | number | boolean | null>) => {
      const prev = [...db.events].reverse().find((e) => e.orderId === o.id);
      const e = makeEvent(prev, o.id, type, "owner", payload, now);
      db.ledger = linkToLedger(e, db.ledger);
      db.events.push(e);
      o.headHash = e.hash;
      o.eventCount = e.seq;
    };
    return createDatasetShare(db, s.address, body as Parameters<typeof createDatasetShare>[2], now, logEv);
  });
  return reply(res);
}

export async function PATCH(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 1000);
  if (!body || typeof body.id !== "string" || body.action !== "revoke") return bad("Invalid dataset revoke request.");
  const id = body.id;

  const res = await run(true, (db, now) => {
    const logEv = (o: Order, type: string, payload: Record<string, string | number | boolean | null>) => {
      const prev = [...db.events].reverse().find((e) => e.orderId === o.id);
      const e = makeEvent(prev, o.id, type, "owner", payload, now);
      db.ledger = linkToLedger(e, db.ledger);
      db.events.push(e);
      o.headHash = e.hash;
      o.eventCount = e.seq;
    };
    return revokeDatasetShare(db, s.address, id, now, logEv);
  });
  return reply(res);
}
