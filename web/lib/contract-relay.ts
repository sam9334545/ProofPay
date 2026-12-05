import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  keccak256,
  stringToHex,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { ANCHOR_RPC } from "@/lib/anchor";
import { CONTRACT_ABIS } from "@/lib/contract-abis";
import { missionTupleFromTypedData, toViem, type WireTypedData } from "@/lib/capsule";
import {
  categoryHash,
  centsFromAmount,
  decodeContractError,
  taskHashOf,
  type ContractAddresses,
} from "@/lib/contracts";
import { guardianAttestationTypedData, intentStructHash } from "@/lib/intents";

/**
 * Server-side contract bridge for Base Sepolia and Local EVM (chainId 84532).
 * Never exposes private keys. Never fakes on-chain confirmations when RPC is unreachable.
 */

const EPHEMERAL_GUARDIAN_KEY: Hex = generatePrivateKey();

function readJsonFile(p: string): Record<string, unknown> | null {
  try {
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function deploymentsDir() {
  const candidates = [
    path.join(process.cwd(), "..", "contracts", "deployments"),
    path.join(process.cwd(), "contracts", "deployments"),
  ];
  return candidates.find((d) => existsSync(d)) ?? candidates[0];
}

export function resolveContracts(): ContractAddresses {
  const envReg = process.env.MISSION_REGISTRY_ADDRESS || process.env.NEXT_PUBLIC_MISSION_REGISTRY_ADDRESS;
  const envEsc = process.env.PROOF_PAY_ESCROW_ADDRESS || process.env.NEXT_PUBLIC_PROOF_PAY_ESCROW_ADDRESS;
  const envUsd = process.env.DEMO_USD_ADDRESS || process.env.NEXT_PUBLIC_DEMO_USD_ADDRESS;
  const envAgentReg = process.env.AGENT_REGISTRY_ADDRESS || process.env.NEXT_PUBLIC_AGENT_REGISTRY_ADDRESS;
  const envAnchorLog = process.env.ANCHOR_LOG_ADDRESS || process.env.NEXT_PUBLIC_ANCHOR_LOG_ADDRESS;
  const envRepReg = process.env.REPUTATION_REGISTRY_ADDRESS || process.env.NEXT_PUBLIC_REPUTATION_REGISTRY_ADDRESS;

  if (envReg && envEsc && envUsd) {
    const rpc = process.env.CONTRACT_RPC_URL || process.env.ANCHOR_RPC_URL || ANCHOR_RPC;
    return {
      chainId: baseSepolia.id,
      network: rpc.includes("127.0.0.1") || rpc.includes("localhost") ? "local-evm" : "base-sepolia",
      rpcUrl: rpc,
      DemoUSD: envUsd as Hex,
      AgentRegistry: envAgentReg as Hex | undefined,
      MissionRegistry: envReg as Hex,
      ProofPayEscrow: envEsc as Hex,
      AnchorLog: envAnchorLog as Hex | undefined,
      ReputationRegistry: envRepReg as Hex | undefined,
    };
  }

  const dir = deploymentsDir();
  const sepolia = readJsonFile(path.join(dir, "base-sepolia.json"));
  const local = readJsonFile(path.join(dir, "local-evm.json"));
  const preferLocal =
    (process.env.CONTRACT_RPC_URL || process.env.ANCHOR_RPC_URL || "").includes("127.0.0.1") ||
    (process.env.CONTRACT_RPC_URL || process.env.ANCHOR_RPC_URL || "").includes("localhost") ||
    (!sepolia && !!local);

  const chosen = preferLocal ? local : sepolia;
  if (chosen && typeof chosen.MissionRegistry === "string" && typeof chosen.ProofPayEscrow === "string") {
    const net = chosen.network === "local-evm" || preferLocal ? "local-evm" : "base-sepolia";
    return {
      chainId: Number(chosen.chainId || baseSepolia.id),
      network: net,
      rpcUrl:
        process.env.CONTRACT_RPC_URL ||
        process.env.ANCHOR_RPC_URL ||
        (typeof chosen.rpcUrl === "string" ? chosen.rpcUrl : ANCHOR_RPC),
      DemoUSD: chosen.DemoUSD as Hex | undefined,
      AgentRegistry: chosen.AgentRegistry as Hex | undefined,
      MissionRegistry: chosen.MissionRegistry as Hex,
      ProofPayEscrow: chosen.ProofPayEscrow as Hex,
      AnchorLog: chosen.AnchorLog as Hex | undefined,
      ReputationRegistry: chosen.ReputationRegistry as Hex | undefined,
      guardianSigner: chosen.guardianSigner as Hex | undefined,
    };
  }

  return { chainId: baseSepolia.id, network: "unconfigured", rpcUrl: process.env.ANCHOR_RPC_URL || ANCHOR_RPC };
}

function relayerAccount() {
  const k = process.env.ANCHOR_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY;
  if (!k || !/^0x[0-9a-fA-F]{64}$/.test(k)) return null;
  return privateKeyToAccount(k as Hex);
}

export function guardianAccount() {
  const k = process.env.GUARDIAN_PRIVATE_KEY || process.env.ANCHOR_PRIVATE_KEY;
  if (k && /^0x[0-9a-fA-F]{64}$/.test(k)) return privateKeyToAccount(k as Hex);
  return privateKeyToAccount(EPHEMERAL_GUARDIAN_KEY);
}

function publicClient(rpcUrl: string) {
  return createPublicClient({ chain: baseSepolia, transport: http(rpcUrl, { timeout: 10_000 }) });
}

export async function contractStatus() {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  const guard = guardianAccount();
  const base = {
    network: cfg.network,
    chainId: cfg.chainId,
    rpcUrl: cfg.rpcUrl,
    deployed: !!(cfg.MissionRegistry && cfg.ProofPayEscrow && cfg.DemoUSD),
    addresses: {
      DemoUSD: cfg.DemoUSD ?? null,
      AgentRegistry: cfg.AgentRegistry ?? null,
      MissionRegistry: cfg.MissionRegistry ?? null,
      ProofPayEscrow: cfg.ProofPayEscrow ?? null,
      AnchorLog: cfg.AnchorLog ?? null,
      ReputationRegistry: cfg.ReputationRegistry ?? null,
    },
    guardianSigner: guard.address.toLowerCase(),
    relayer: rel ? { enabled: true, address: rel.address, funded: false as boolean | undefined, balanceEth: undefined as string | undefined } : { enabled: false },
    rpcReachable: false,
  };
  if (!cfg.rpcUrl) return base;
  try {
    const pub = publicClient(cfg.rpcUrl);
    await pub.getBlockNumber();
    base.rpcReachable = true;
    if (rel) {
      const wei = await pub.getBalance({ address: rel.address });
      base.relayer = {
        enabled: true,
        address: rel.address,
        balanceEth: (Number(wei) / 1e18).toFixed(5),
        funded: wei > BigInt(0),
      };
    }
  } catch {
    base.rpcReachable = false;
  }
  return base;
}

export async function signGuardianAttestation(p: {
  intent: {
    missionId: string;
    agentWallet: string;
    vendor: string;
    amountCents: string;
    category: string;
    taskHash: string;
    nonce: string;
    deadline: string;
  };
  decision: "BLOCK" | "APPROVE" | "REVIEW";
  validUntilSec: number;
  guardianNonce: string;
  verifyingContract?: string;
}) {
  const cfg = resolveContracts();
  const vc = p.verifyingContract ?? cfg.ProofPayEscrow;
  const iHash = intentStructHash(p.intent);
  const td = guardianAttestationTypedData({
    intentHash: iHash,
    missionId: p.intent.missionId,
    decision: p.decision,
    validUntilSec: p.validUntilSec,
    guardianNonce: p.guardianNonce,
    verifyingContract: vc,
  });
  const acc = guardianAccount();
  const signature = await acc.signTypedData(toViem(td) as Parameters<typeof acc.signTypedData>[0]);
  return {
    typedData: td,
    attestation: td.message,
    signature,
    signer: acc.address.toLowerCase(),
  };
}

export async function relayRegisterAgent(p: {
  owner: string;
  agentId: string;
  agentWallet: string;
  nonce: string;
  deadlineSec: number;
  ownerSig: string;
  agentSig: string;
}): Promise<{ ok: true; tx: string; block?: number; network: "base-sepolia" | "local-evm" } | { ok: false; error: string }> {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  if (!cfg.AgentRegistry || !cfg.rpcUrl || cfg.network === "unconfigured") {
    return { ok: false, error: "Contracts are not deployed on an active RPC." };
  }
  if (!rel) return { ok: false, error: "No relayer key configured (ANCHOR_PRIVATE_KEY)." };
  try {
    const pub = publicClient(cfg.rpcUrl);
    const wallet = createWalletClient({ account: rel, chain: baseSepolia, transport: http(cfg.rpcUrl, { timeout: 15_000 }) });
    const tx = await wallet.writeContract({
      address: cfg.AgentRegistry,
      abi: CONTRACT_ABIS.AgentRegistry,
      functionName: "registerAgent",
      args: [
        p.owner as Hex,
        p.agentId,
        p.agentWallet as Hex,
        BigInt(p.nonce),
        BigInt(p.deadlineSec),
        p.ownerSig as Hex,
        p.agentSig as Hex,
      ],
    });
    const r = await pub.waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { ok: true, tx, block: Number(r.blockNumber), network: cfg.network };
  } catch (e) {
    return { ok: false, error: decodeContractError(e).reason };
  }
}

export async function relayCreateMission(
  td: WireTypedData,
  signature: string
): Promise<{ ok: true; tx: string; block?: number; missionId: string; network: "base-sepolia" | "local-evm" } | { ok: false; error: string }> {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  if (!cfg.MissionRegistry || !cfg.rpcUrl || cfg.network === "unconfigured") {
    return { ok: false, error: "MissionRegistry is not deployed on an active RPC." };
  }
  if (!rel) return { ok: false, error: "No relayer key configured (ANCHOR_PRIVATE_KEY)." };
  try {
    const pub = publicClient(cfg.rpcUrl);
    const wallet = createWalletClient({ account: rel, chain: baseSepolia, transport: http(cfg.rpcUrl, { timeout: 15_000 }) });
    const tuple = missionTupleFromTypedData(td);
    const tx = await wallet.writeContract({
      address: cfg.MissionRegistry,
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "createMission",
      args: [tuple, signature as Hex],
    });
    const r = await pub.waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { ok: true, tx, block: Number(r.blockNumber), missionId: tuple.capsuleHash, network: cfg.network };
  } catch (e) {
    return { ok: false, error: decodeContractError(e).reason };
  }
}

export async function relayAnchorLog(
  orderId: string,
  headHash: string,
  count: number
): Promise<{ ok: true; tx: string; block?: number; method: "anchor-log" } | { ok: false; error: string }> {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  if (!cfg.AnchorLog || !cfg.rpcUrl || !rel || cfg.network === "unconfigured") {
    return { ok: false, error: "AnchorLog not configured." };
  }
  try {
    const pub = publicClient(cfg.rpcUrl);
    const wallet = createWalletClient({ account: rel, chain: baseSepolia, transport: http(cfg.rpcUrl, { timeout: 15_000 }) });
    const key = keccak256(stringToHex(orderId));
    const head = `0x${headHash}` as Hex;
    const tx = await wallet.writeContract({
      address: cfg.AnchorLog,
      abi: CONTRACT_ABIS.AnchorLog,
      functionName: "anchor",
      args: [key, head, count],
    });
    const r = await pub.waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { ok: true, tx, block: Number(r.blockNumber), method: "anchor-log" };
  } catch (e) {
    return { ok: false, error: decodeContractError(e).reason };
  }
}

export async function readOnChainWalletState(owner: string, missionId?: string) {
  const cfg = resolveContracts();
  if (!cfg.rpcUrl || cfg.network === "unconfigured" || !cfg.DemoUSD || !cfg.ProofPayEscrow) {
    return { available: false as const, network: cfg.network };
  }
  try {
    const pub = publicClient(cfg.rpcUrl);
    const [bal, allow, missionActive, missionAvail] = await Promise.all([
      pub.readContract({ address: cfg.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "balanceOf", args: [owner as Hex] }),
      pub.readContract({ address: cfg.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "allowance", args: [owner as Hex, cfg.ProofPayEscrow] }),
      missionId && cfg.MissionRegistry
        ? pub.readContract({ address: cfg.MissionRegistry, abi: CONTRACT_ABIS.MissionRegistry, functionName: "isActive", args: [missionId as Hex] })
        : Promise.resolve(null),
      missionId && cfg.MissionRegistry
        ? pub.readContract({ address: cfg.MissionRegistry, abi: CONTRACT_ABIS.MissionRegistry, functionName: "available", args: [missionId as Hex] })
        : Promise.resolve(null),
    ]);
    return {
      available: true as const,
      network: cfg.network,
      balanceDemoUsd: Number(bal) / 1e6,
      allowanceDemoUsd: Number(allow) / 1e6,
      missionActive,
      missionAvailableDemoUsd: missionAvail !== null ? Number(missionAvail) / 100 : null,
    };
  } catch {
    return { available: false as const, network: cfg.network };
  }
}

/** Runs a real `eth_call` simulation against ProofPayEscrow to verify whether the contract accepts or reverts. */
export async function simulateEscrowCall(p: {
  owner: string;
  missionId: string;
  vendor: string;
  amount: number;
  category: string;
  task: string;
  deadlineSec: number;
}): Promise<{ ok: true; network: "base-sepolia" | "local-evm" } | { ok: false; errorName: string; reason: string; network: string }> {
  const cfg = resolveContracts();
  if (!cfg.ProofPayEscrow || !cfg.rpcUrl || cfg.network === "unconfigured") {
    return { ok: false, errorName: "NotDeployed", reason: "Contracts are not deployed on an active RPC.", network: cfg.network };
  }
  try {
    const pub = publicClient(cfg.rpcUrl);
    await pub.simulateContract({
      account: p.owner as Hex,
      address: cfg.ProofPayEscrow,
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "createEscrow",
      args: [
        p.missionId as Hex,
        p.vendor as Hex,
        centsFromAmount(p.amount),
        categoryHash(p.category),
        taskHashOf(p.task),
        BigInt(p.deadlineSec),
      ],
    });
    return { ok: true, network: cfg.network };
  } catch (e) {
    const d = decodeContractError(e);
    return { ok: false, errorName: d.name, reason: d.reason, network: cfg.network };
  }
}

/** Parses EscrowCreated(id, ...) from a submitted transaction receipt. */
export async function verifyTxReceipt(txHash: string) {
  const cfg = resolveContracts();
  if (!cfg.rpcUrl || cfg.network === "unconfigured") return { verified: false as const, reason: "Contracts not configured." };
  try {
    const pub = publicClient(cfg.rpcUrl);
    const receipt = await pub.getTransactionReceipt({ hash: txHash as Hex });
    let escrowId: string | undefined;
    for (const l of receipt.logs) {
      try {
        const decoded = decodeEventLog({ abi: CONTRACT_ABIS.ProofPayEscrow, data: l.data, topics: l.topics });
        if (decoded.eventName === "EscrowCreated") {
          const args = decoded.args as unknown as { id?: bigint };
          if (args.id !== undefined) escrowId = args.id.toString();
        }
      } catch {
        /* ignore unrelated logs */
      }
    }
    return {
      verified: receipt.status === "success",
      status: receipt.status,
      blockNumber: Number(receipt.blockNumber),
      network: cfg.network,
      ...(escrowId ? { escrowId } : {}),
    };
  } catch (e) {
    return { verified: false as const, reason: e instanceof Error ? e.message : "Could not read receipt." };
  }
}

/** Records verifiable category-scoped settlement outcomes onto ReputationRegistry.sol (best-effort; never blocks settlement). */
export async function relayRecordReputation(p: {
  subject: string;
  category: string;
  amount: number;
  positive: boolean;
  evidenceId: string;
}): Promise<{ ok: true; tx: string; block?: number } | { ok: false; error: string }> {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  if (!cfg.ReputationRegistry || !cfg.rpcUrl || !rel || cfg.network === "unconfigured" || !/^0x[0-9a-fA-F]{40}$/.test(p.subject)) {
    return { ok: false, error: "ReputationRegistry not configured." };
  }
  try {
    const pub = publicClient(cfg.rpcUrl);
    const wallet = createWalletClient({ account: rel, chain: baseSepolia, transport: http(cfg.rpcUrl, { timeout: 15_000 }) });
    const tx = await wallet.writeContract({
      address: cfg.ReputationRegistry,
      abi: CONTRACT_ABIS.ReputationRegistry,
      functionName: "recordFeedback",
      args: [p.subject as Hex, categoryHash(p.category), centsFromAmount(p.amount), p.positive, taskHashOf(p.evidenceId)],
    });
    const r = await pub.waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { ok: true, tx, block: Number(r.blockNumber) };
  } catch (e) {
    return { ok: false, error: decodeContractError(e).reason };
  }
}
