import { NextResponse, type NextRequest } from "next/server";
import { contractStatus, readOnChainWalletState, resolveContracts, simulateEscrowCall, verifyTxReceipt, type EscrowPhase } from "@/lib/contract-relay";
import { authed, bad, readJson, run } from "@/lib/market-api";

const VALID_PHASES: EscrowPhase[] = ["fund", "submit", "release", "refund", "dispute_resolve"];
const ALLOWED_ORDER_STATUS: Record<EscrowPhase, string[]> = {
  fund: ["PENDING", "ACCEPTED", "REJECTED", "SUBMITTED", "DISPUTED", "SPLIT_SETTLED", "RELEASED"],
  submit: ["SUBMITTED", "REJECTED", "DISPUTED", "SPLIT_SETTLED", "RELEASED"],
  release: ["RELEASED"],
  refund: ["REFUNDED", "CANCELLED", "DECLINED", "EXPIRED"],
  dispute_resolve: ["SPLIT_SETTLED"],
};

export async function GET(req: NextRequest) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const status = await contractStatus();
  const missionId = req.nextUrl.searchParams.get("missionId") ?? undefined;
  const agentWallet = req.nextUrl.searchParams.get("agentWallet") ?? undefined;
  const wallet = await readOnChainWalletState(s.address, missionId, agentWallet);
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

const PHASE_ORDER: Record<string, number> = {
  SIMULATED: 0,
  REVERTED: 0,
  FUNDED: 1,
  SUBMITTED: 2,
  RELEASED: 3,
  REFUNDED: 3,
  SPLIT_SETTLED: 3,
};

const TARGET_RANK: Record<EscrowPhase, number> = {
  fund: 1,
  submit: 2,
  release: 3,
  refund: 3,
  dispute_resolve: 3,
};

  if (body.action === "verify_tx") {
    const orderId = String(body.orderId ?? "").trim();
    const tx = String(body.tx ?? "").trim();
    const phase = VALID_PHASES.find((p) => p === body.phase);
    if (!orderId) return bad("orderId is required.");
    if (!phase) return bad("Invalid or unsupported escrow verification phase.");
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return bad("Invalid transaction hash.");

    const prep = await run(false, (db) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return { error: "Order not found.", status: 404 as const };
      if (!ALLOWED_ORDER_STATUS[phase].includes(o.status)) {
        return { error: `Order status ${o.status} is not eligible for "${phase}" on-chain verification.`, status: 409 as const };
      }
      if (o.onChainEscrow && (PHASE_ORDER[o.onChainEscrow.status] ?? 0) >= TARGET_RANK[phase] && TARGET_RANK[phase] < 3) {
        return { error: `Order already verified at on-chain status ${o.onChainEscrow.status}; cannot regress to "${phase}".`, status: 409 as const };
      }
      const reusedTx = db.orders.some((x) => x.id !== orderId && x.onChainEscrow?.tx?.toLowerCase() === tx.toLowerCase());
      if (reusedTx) {
        return { error: "Transaction hash is already bound to another order.", status: 409 as const };
      }
      const agent = db.agents.find((a) => a.id === o.agentId && a.owner === s.address);
      return {
        orderId: o.id,
        phase,
        escrowId: o.onChainEscrow?.escrowId,
        missionId: agent?.onChainMission?.missionId ?? agent?.capsule?.hash,
        owner: o.owner,
        vendor: o.vendor,
        amountCents: BigInt(Math.round(o.amount * 100)),
        ...(o.dispute?.vendorBps !== undefined ? { vendorBps: o.dispute.vendorBps } : {}),
      };
    });
    if ("error" in prep) return bad(prep.error ?? "Verification failed.", prep.status);

    const v = await verifyTxReceipt(tx, prep);
    if (!v.verified) return NextResponse.json(v, { status: 400 });

    const saved = await run(true, (db) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return { error: "Order not found.", status: 404 as const };
      if (o.onChainEscrow?.escrowId && o.onChainEscrow.escrowId !== v.escrowId) {
        return { error: "Order is already bound to a different on-chain escrowId.", status: 409 as const };
      }
      const duplicateOrder = db.orders.find(
        (x) =>
          x.id !== orderId &&
          (x.onChainEscrow?.tx?.toLowerCase() === tx.toLowerCase() ||
            (x.onChainEscrow?.escrowId === v.escrowId && x.onChainEscrow?.network === v.network))
      );
      if (duplicateOrder) {
        return { error: "On-chain escrow ID or transaction hash is already bound to another order.", status: 409 as const };
      }
      if (o.onChainEscrow && (PHASE_ORDER[o.onChainEscrow.status] ?? 0) > (PHASE_ORDER[v.derivedStatus] ?? 0)) {
        return { error: "Cannot regress verified on-chain status backwards.", status: 409 as const };
      }
      o.onChainEscrow = {
        escrowId: v.escrowId,
        tx,
        block: v.blockNumber,
        network: v.network,
        status: v.derivedStatus,
        verified: true,
      };
      return { ok: true as const };
    });
    if ("error" in saved) return bad(saved.error ?? "Could not persist verified receipt.", saved.status);
    return NextResponse.json(v);
  }

  return bad("Unsupported contract action.");
}
