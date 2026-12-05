import { NextResponse, type NextRequest } from "next/server";
import { activateOwnerKillSwitch, getKillSwitchState, resumeOwnerKillSwitch } from "@/lib/advanced-features";
import { authed, bad, readJson, run } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const state = await run(false, (db) => getKillSwitchState(db, s.address));
  return NextResponse.json(state);
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 1000);
  if (!body || (body.action !== "activate" && body.action !== "resume")) {
    return bad("Specify action: activate or resume.");
  }
  if (body.action === "activate" && body.confirm !== true) {
    return bad("Explicit confirmation is required to activate the emergency kill switch.");
  }

  const out = await run(true, (db, now) => {
    if (body.action === "activate") {
      return {
        ...activateOwnerKillSwitch(db, s.address, typeof body.reason === "string" ? body.reason : undefined, now, typeof body.onChainTx === "string" ? body.onChainTx : undefined),
        agents: db.agents.filter((a) => a.owner === s.address),
      };
    }
    return {
      ...resumeOwnerKillSwitch(db, s.address, now),
      agents: db.agents.filter((a) => a.owner === s.address),
    };
  });
  return NextResponse.json(out);
}
