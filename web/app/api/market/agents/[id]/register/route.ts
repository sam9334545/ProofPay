import { NextResponse, type NextRequest } from "next/server";
import { relayRegisterAgent, resolveContracts } from "@/lib/contract-relay";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { agentRegistrationRequest, submitAgentRegistration } from "@/lib/market-ops";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  return reply(await run(true, (db, now) => agentRegistrationRequest(db, s, id.slice(0, 40), now)));
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const aid = id.slice(0, 40);
  const body = await readJson(req, 2000);
  if (!body || typeof body.signature !== "string") return bad("Send the owner registration signature.");
  const res = await run(true, (db, now) => submitAgentRegistration(db, s, aid, String(body.signature), now));
  if (!res.ok) return reply(res);

  const cfg = resolveContracts();
  if (cfg.network !== "unconfigured" && cfg.AgentRegistry && res.data.agentRegistration) {
    const reg = res.data.agentRegistration;
    const tx = await relayRegisterAgent({
      owner: s.address,
      agentId: res.data.id,
      agentWallet: reg.agentWallet,
      nonce: reg.nonce,
      deadlineSec: reg.deadline,
      ownerSig: reg.ownerSig,
      agentSig: reg.agentSig,
    });
    if (tx.ok) {
      await run(true, (db) => {
        const a = db.agents.find((x) => x.id === aid && x.owner === s.address);
        if (a?.agentRegistration) a.agentRegistration.onChainTx = tx.tx;
      });
    }
  }
  const latest = await run(false, (db) => db.agents.find((x) => x.id === aid && x.owner === s.address));
  return NextResponse.json(latest ?? res.data);
}
