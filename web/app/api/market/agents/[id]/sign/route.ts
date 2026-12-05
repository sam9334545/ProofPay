import { NextResponse, type NextRequest } from "next/server";
import { capsuleFields } from "@/lib/market";
import { typedDataFor } from "@/lib/capsule";
import { relayCreateMission, relayRegisterAgent, resolveContracts } from "@/lib/contract-relay";
import { authed, bad, readJson, reply, run } from "@/lib/market-api";
import { signingRequest, submitSignature } from "@/lib/market-ops";

type Ctx = { params: Promise<{ id: string }> };

/** Step 1: get the exact EIP-712 v2 typed data (and optional AgentRegistry registration) to sign. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  return reply(await run(true, (db, now) => signingRequest(db, s, id.slice(0, 40), now)));
}

/** Step 2: verify the wallet's signature, save the capsule, and relay on-chain if configured. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const aid = id.slice(0, 40);
  const body = await readJson(req, 4000);
  if (!body || typeof body.signature !== "string") return bad("Send the signature from your wallet.");
  const signature = body.signature;
  const registrationSignature = typeof body.registrationSignature === "string" ? body.registrationSignature : undefined;

  const res = await run(true, (db, now) => submitSignature(db, s, aid, signature, now, registrationSignature));
  if (!res.ok) return reply(res);

  // Best-effort on-chain relay when contracts and relayer are active (never blocks off-chain signature storage).
  const cfg = resolveContracts();
  if (cfg.network !== "unconfigured" && cfg.MissionRegistry) {
    const stored = res.data;
    if (stored.agentRegistration && !stored.agentRegistration.onChainTx) {
      const regTx = await relayRegisterAgent({
        owner: s.address,
        agentId: stored.id,
        agentWallet: stored.agentRegistration.agentWallet,
        nonce: stored.agentRegistration.nonce,
        deadlineSec: stored.agentRegistration.deadline,
        ownerSig: stored.agentRegistration.ownerSig,
        agentSig: stored.agentRegistration.agentSig,
      });
      if (regTx.ok) {
        await run(true, (db) => {
          const a = db.agents.find((x) => x.id === aid && x.owner === s.address);
          if (a?.agentRegistration) a.agentRegistration.onChainTx = regTx.tx;
        });
      }
    }
    if (stored.capsule) {
      const td = typedDataFor({ ...capsuleFields(stored, s.address), parentHash: stored.capsule.parentHash }, stored.capsule.nonce);
      const relayed = await relayCreateMission(td, stored.capsule.signature);
      await run(true, (db) => {
        const a = db.agents.find((x) => x.id === aid && x.owner === s.address);
        if (!a) return;
        a.onChainMission = relayed.ok
          ? { missionId: relayed.missionId, verifyingContract: cfg.MissionRegistry!, tx: relayed.tx, block: relayed.block, status: "REGISTERED", network: relayed.network }
          : { missionId: stored.capsule!.hash, verifyingContract: cfg.MissionRegistry!, status: "FAILED", error: relayed.error };
      });
    }
    const updated = await run(false, (db) => db.agents.find((x) => x.id === aid && x.owner === s.address));
    if (updated) return NextResponse.json(updated);
  }

  return reply(res);
}
