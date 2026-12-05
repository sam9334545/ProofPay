import { NextResponse, type NextRequest } from "next/server";
import { contractStatus, readOnChainWalletState, resolveContracts, simulateEscrowCall, verifyTxReceipt } from "@/lib/contract-relay";
import { authed, bad, readJson, run } from "@/lib/market-api";

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const status = await contractStatus();
  const missionId = req.nextUrl.searchParams.get("missionId") ?? undefined;
  const wallet = await readOnChainWalletState(s.address, missionId);
  return NextResponse.json({ ...status, wallet });
}

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  const body = await readJson(req, 4000);
  if (!body || typeof body.action !== "string") return bad("Invalid contract action.");

  if (body.action === "simulate_revert") {
    const agentId = String(body.agentId ?? "");
    const serviceId = String(body.serviceId ?? "");
    const amount = Number(body.amount ?? 0);
    const task = String(body.task ?? "Contract verification check");

    const info = await run(false, (db) => {
      const agent = db.agents.find((a) => a.id === agentId && a.owner === s.address);
      const svc = db.services.find((x) => x.id === serviceId);
      return { agent, svc };
    });
    if (!info.agent || !info.svc) return bad("Agent or service not found.", 404);
    const missionId = info.agent.onChainMission?.missionId ?? info.agent.capsule?.hash;
    if (!missionId) return bad("This agent has no signed capsule hash yet.", 409);

    const cfg = resolveContracts();
    if (cfg.network === "unconfigured") {
      return NextResponse.json({
        executed: false,
        network: "unconfigured",
        reason: "Contracts are not deployed to an active RPC yet. Start local EVM (`cd contracts && npm run local-chain`) or deploy to Base Sepolia.",
      });
    }

    const sim = await simulateEscrowCall({
      owner: s.address,
      missionId,
      vendor: info.svc.vendor,
      amount,
      category: info.svc.category,
      task,
      deadlineSec: Math.floor(Date.now() / 1000) + 86400,
    });
    return NextResponse.json({ executed: true, ...sim });
  }

  if (body.action === "verify_tx") {
    const orderId = String(body.orderId ?? "");
    const tx = String(body.tx ?? "");
    const phase = String(body.phase ?? "fund");
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return bad("Invalid transaction hash.");

    const v = await verifyTxReceipt(tx);
    if (!v.verified) return NextResponse.json(v, { status: 400 });

    await run(true, (db) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return;
      o.onChainEscrow = {
        ...o.onChainEscrow,
        ...(v.escrowId ? { escrowId: v.escrowId } : {}),
        tx,
        block: v.blockNumber,
        network: v.network === "local-evm" ? "local-evm" : "base-sepolia",
        status: phase === "release" ? "RELEASED" : phase === "refund" ? "REFUNDED" : phase === "submit" ? "SUBMITTED" : "FUNDED",
      };
    });
    return NextResponse.json(v);
  }

  return bad("Unsupported contract action.");
}
