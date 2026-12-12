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
import { privateKeyToAccount } from "viem/accounts";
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

export class GuardianConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuardianConfigError";
  }
}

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

export function guardianKeyStatus() {
  const k = process.env.GUARDIAN_PRIVATE_KEY;
  if (!k || !k.trim()) {
    return {
      ok: false as const,
      configured: false as const,
      address: null as string | null,
      reason: "Guardian signing key is not configured (set dedicated GUARDIAN_PRIVATE_KEY).",
    };
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(k.trim())) {
    return {
      ok: false as const,
      configured: false as const,
      address: null as string | null,
      reason: "GUARDIAN_PRIVATE_KEY is malformed (expected 0x-prefixed 64-character hex key).",
    };
  }
  const acc = privateKeyToAccount(k.trim() as Hex);
  const rel = relayerAccount();
  if (rel && rel.address.toLowerCase() === acc.address.toLowerCase()) {
    return {
      ok: false as const,
      configured: false as const,
      address: acc.address.toLowerCase(),
      reason: "GUARDIAN_PRIVATE_KEY must be independent from the relayer key (ANCHOR_PRIVATE_KEY).",
    };
  }
  return {
    ok: true as const,
    configured: true as const,
    account: acc,
    address: acc.address.toLowerCase(),
    reason: null as string | null,
  };
}

export function guardianAccount() {
  const st = guardianKeyStatus();
  if (!st.ok) throw new GuardianConfigError(st.reason);
  return st.account;
}

export async function readOnChainGuardianStatus(
  cfg: ContractAddresses = resolveContracts(),
  pubClient?: { readContract: (args: { address: Hex; abi: readonly unknown[]; functionName: string; args?: readonly unknown[] }) => Promise<unknown> }
) {
  const g = guardianKeyStatus();
  const configuredAddress = g.address;
  const deploymentAddress = cfg.guardianSigner ? cfg.guardianSigner.toLowerCase() : null;
  let onChainAddress: string | null = null;
  let readError: string | null = null;

  if (cfg.ProofPayEscrow && (pubClient || (cfg.rpcUrl && cfg.network !== "unconfigured"))) {
    try {
      const pub = pubClient ?? publicClient(cfg.rpcUrl!);
      const raw = await pub.readContract({
        address: cfg.ProofPayEscrow,
        abi: CONTRACT_ABIS.ProofPayEscrow,
        functionName: "guardianSigner",
      });
      if (typeof raw === "string" && /^0x[0-9a-fA-F]{40}$/.test(raw)) {
        onChainAddress = raw.toLowerCase();
      }
    } catch (e) {
      readError = e instanceof Error ? e.message : "Could not read on-chain guardianSigner.";
    }
  }

  const targetAddress = onChainAddress ?? deploymentAddress;
  const matches = configuredAddress && targetAddress ? configuredAddress === targetAddress : null;
  let mismatchReason: string | null = g.reason;
  if (!mismatchReason && matches === false) {
    mismatchReason = `Configured Guardian address (${configuredAddress}) does not match ProofPayEscrow.guardianSigner() (${targetAddress}).`;
  }

  return {
    configured: g.ok,
    configuredAddress,
    onChainAddress,
    deploymentAddress,
    matches,
    mismatchReason,
    readError,
  };
}

function publicClient(rpcUrl: string) {
  return createPublicClient({ chain: baseSepolia, transport: http(rpcUrl, { timeout: 10_000 }) });
}

export async function contractStatus() {
  const cfg = resolveContracts();
  const rel = relayerAccount();
  const g = guardianKeyStatus();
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
    guardianSigner: g.address,
    guardianConfigured: g.ok,
    guardianError: g.reason,
    guardianOnChain: {
      onChainAddress: null as string | null,
      matches: null as boolean | null,
      mismatchReason: g.reason,
    },
    relayer: rel ? { enabled: true, address: rel.address, funded: false as boolean | undefined, balanceEth: undefined as string | undefined } : { enabled: false },
    rpcReachable: false,
  };
  if (!cfg.rpcUrl) return base;
  try {
    const pub = publicClient(cfg.rpcUrl);
    await pub.getBlockNumber();
    base.rpcReachable = true;
    const gChain = await readOnChainGuardianStatus(cfg, pub as never);
    base.guardianOnChain = {
      onChainAddress: gChain.onChainAddress,
      matches: gChain.matches,
      mismatchReason: gChain.mismatchReason,
    };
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

export type WalletBalanceStatus =
  | { ok: true; address: string; balance: number }
  | { ok: false; address: string; error: string };

const rawTokenUnitsToWhole = (v: bigint) => Number(v / BigInt(10_000)) / 100;

export async function readOnChainWalletState(owner: string, missionId?: string, agentWallet?: string) {
  const cfg = resolveContracts();
  const normOwner = owner.toLowerCase();
  const validAgent = agentWallet && /^0x[0-9a-fA-F]{40}$/.test(agentWallet) ? agentWallet.toLowerCase() : null;

  if (!cfg.rpcUrl || cfg.network === "unconfigured" || !cfg.DemoUSD || !cfg.ProofPayEscrow) {
    const errMsg = "Contracts not deployed on an active RPC.";
    return {
      available: false as const,
      network: cfg.network,
      ownerWallet: { ok: false as const, address: normOwner, error: errMsg } satisfies WalletBalanceStatus,
      agentWallet: validAgent ? ({ ok: false as const, address: validAgent, error: errMsg } satisfies WalletBalanceStatus) : null,
    };
  }
  try {
    const pub = publicClient(cfg.rpcUrl);
    const [balRes, allowRes, missionActiveRes, missionAvailRes, agentBalRes] = await Promise.allSettled([
      pub.readContract({ address: cfg.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "balanceOf", args: [normOwner as Hex] }),
      pub.readContract({ address: cfg.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "allowance", args: [normOwner as Hex, cfg.ProofPayEscrow] }),
      missionId && cfg.MissionRegistry
        ? pub.readContract({ address: cfg.MissionRegistry, abi: CONTRACT_ABIS.MissionRegistry, functionName: "isActive", args: [missionId as Hex] })
        : Promise.resolve(null),
      missionId && cfg.MissionRegistry
        ? pub.readContract({ address: cfg.MissionRegistry, abi: CONTRACT_ABIS.MissionRegistry, functionName: "available", args: [missionId as Hex] })
        : Promise.resolve(null),
      validAgent
        ? pub.readContract({ address: cfg.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "balanceOf", args: [validAgent as Hex] })
        : Promise.resolve(null),
    ]);

    const ownerWallet: WalletBalanceStatus =
      balRes.status === "fulfilled"
        ? { ok: true, address: normOwner, balance: rawTokenUnitsToWhole(BigInt(String(balRes.value))) }
        : { ok: false, address: normOwner, error: "Could not read owner balance from EVM node." };

    const agentWalletStatus: WalletBalanceStatus | null = !validAgent
      ? null
      : agentBalRes.status === "fulfilled" && agentBalRes.value !== null
        ? { ok: true, address: validAgent, balance: rawTokenUnitsToWhole(BigInt(String(agentBalRes.value))) }
        : { ok: false, address: validAgent, error: "Could not read agent wallet balance from EVM node." };

    if (!ownerWallet.ok && (!agentWalletStatus || !agentWalletStatus.ok)) {
      return {
        available: false as const,
        network: cfg.network,
        ownerWallet,
        agentWallet: agentWalletStatus,
      };
    }

    const allow = allowRes.status === "fulfilled" ? rawTokenUnitsToWhole(BigInt(String(allowRes.value))) : null;
    const missionActive = missionActiveRes.status === "fulfilled" ? missionActiveRes.value : null;
    const missionAvail = missionAvailRes.status === "fulfilled" ? missionAvailRes.value : null;

    return {
      available: true as const,
      network: cfg.network,
      balanceDemoInr: ownerWallet.ok ? ownerWallet.balance : null,
      allowanceDemoInr: allow,
      missionActive,
      missionAvailableDemoInr: missionAvail !== null ? Number(missionAvail) / 100 : null,
      ownerWallet,
      agentWallet: agentWalletStatus,
    };
  } catch {
    const errMsg = "Could not reach EVM node to read balances.";
    return {
      available: false as const,
      network: cfg.network,
      ownerWallet: { ok: false as const, address: normOwner, error: errMsg } satisfies WalletBalanceStatus,
      agentWallet: validAgent ? ({ ok: false as const, address: validAgent, error: errMsg } satisfies WalletBalanceStatus) : null,
    };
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

export type EscrowPhase = "fund" | "submit" | "release" | "refund" | "dispute_resolve";

const PHASE_TO_EVENT: Record<
  EscrowPhase,
  {
    eventName: "EscrowCreated" | "Submitted" | "Released" | "Refunded" | "DisputeResolved";
    derivedStatus: "FUNDED" | "SUBMITTED" | "RELEASED" | "REFUNDED" | "SPLIT_SETTLED";
  }
> = {
  fund: { eventName: "EscrowCreated", derivedStatus: "FUNDED" },
  submit: { eventName: "Submitted", derivedStatus: "SUBMITTED" },
  release: { eventName: "Released", derivedStatus: "RELEASED" },
  refund: { eventName: "Refunded", derivedStatus: "REFUNDED" },
  dispute_resolve: { eventName: "DisputeResolved", derivedStatus: "SPLIT_SETTLED" },
};

export type VerifyEscrowExpectation = {
  orderId: string;
  phase: EscrowPhase;
  escrowId?: string;
  missionId?: string;
  owner?: string;
  vendor: string;
  amountCents: bigint;
  vendorBps?: number;
};

export type ReceiptLogLike = {
  address: string;
  data: Hex;
  topics: [Hex, ...Hex[]] | Hex[];
};

export type ReceiptLike = {
  status: "success" | "reverted" | string;
  to?: string | null;
  blockNumber: bigint | number;
  logs: readonly ReceiptLogLike[];
};

export type ReceiptClientLike = {
  getTransactionReceipt: (args: { hash: Hex }) => Promise<ReceiptLike | null>;
  readContract?: (args: { address: Hex; abi: readonly unknown[]; functionName: string; args?: readonly unknown[] }) => Promise<unknown>;
};

export async function verifyEscrowReceiptWithClient(
  pub: ReceiptClientLike,
  cfg: ContractAddresses,
  txHash: string,
  expected: VerifyEscrowExpectation
) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return { verified: false as const, reason: "Invalid transaction hash." };
  }
  if (!cfg.ProofPayEscrow || cfg.network === "unconfigured") {
    return { verified: false as const, reason: "ProofPayEscrow contract is not configured." };
  }
  if (!expected.missionId || !/^0x[0-9a-fA-F]{64}$/.test(expected.missionId)) {
    return { verified: false as const, reason: "Order does not have a signed missionId to bind against on-chain events." };
  }

  let receipt: ReceiptLike | null;
  try {
    receipt = await pub.getTransactionReceipt({ hash: txHash as Hex });
  } catch (e) {
    return { verified: false as const, reason: e instanceof Error ? e.message : "Could not read transaction receipt." };
  }
  if (!receipt) {
    return { verified: false as const, reason: "Transaction receipt was not found." };
  }
  if (receipt.status !== "success") {
    return { verified: false as const, reason: "Transaction reverted on-chain and cannot verify payment." };
  }
  const escrowAddr = cfg.ProofPayEscrow.toLowerCase();
  if (!receipt.to || receipt.to.toLowerCase() !== escrowAddr) {
    return { verified: false as const, reason: "Transaction destination does not match the configured ProofPayEscrow contract." };
  }

  const spec = PHASE_TO_EVENT[expected.phase];
  const escrowLogs = receipt.logs.filter((l) => l.address?.toLowerCase() === escrowAddr);
  let matchedEvent: { eventName: string; args: Record<string, unknown> } | null = null;
  for (const l of escrowLogs) {
    try {
      const decoded = decodeEventLog({
        abi: CONTRACT_ABIS.ProofPayEscrow,
        data: l.data,
        topics: l.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === spec.eventName) {
        matchedEvent = { eventName: decoded.eventName, args: (decoded.args ?? {}) as unknown as Record<string, unknown> };
        break;
      }
    } catch {
      /* ignore events from other signatures */
    }
  }

  if (!matchedEvent) {
    return {
      verified: false as const,
      reason: `Expected ProofPayEscrow event ${spec.eventName} for phase "${expected.phase}" was not emitted.`,
    };
  }

  const rawId = matchedEvent.args.id;
  if (rawId === undefined) {
    return { verified: false as const, reason: "Matched ProofPayEscrow event is missing escrow id." };
  }
  const escrowId = String(rawId);
  if (expected.escrowId && expected.escrowId !== escrowId) {
    return { verified: false as const, reason: `Event escrow ID (${escrowId}) does not match order escrow ID (${expected.escrowId}).` };
  }

  if (spec.eventName === "EscrowCreated") {
    const mission = String(matchedEvent.args.mission ?? "").toLowerCase();
    const vendor = String(matchedEvent.args.vendor ?? "").toLowerCase();
    const amountCents = BigInt(String(matchedEvent.args.amountCents ?? "0"));
    if (mission !== expected.missionId.toLowerCase()) {
      return { verified: false as const, reason: "Event missionId does not match this order." };
    }
    if (vendor !== expected.vendor.toLowerCase()) {
      return { verified: false as const, reason: "Event vendor address does not match this order." };
    }
    if (amountCents !== expected.amountCents) {
      return { verified: false as const, reason: "Event amountCents does not match this order." };
    }
  } else {
    // Non-creation events must match either a pre-verified escrowId OR on-chain orders(id) fields.
    if (spec.eventName === "Released" || spec.eventName === "Refunded") {
      const eventAmountCents = BigInt(String(matchedEvent.args.amountCents ?? "0"));
      if (eventAmountCents !== expected.amountCents) {
        return { verified: false as const, reason: "Event settlement amountCents does not match this order." };
      }
    }
    if (spec.eventName === "DisputeResolved" && expected.vendorBps !== undefined) {
      const eventBps = Number(matchedEvent.args.vendorBps ?? -1);
      if (eventBps !== expected.vendorBps) {
        return { verified: false as const, reason: "Event DisputeResolved vendorBps does not match order dispute settlement." };
      }
    }
    if (pub.readContract) {
      const rawOrder = await pub
        .readContract({
          address: cfg.ProofPayEscrow,
          abi: CONTRACT_ABIS.ProofPayEscrow,
          functionName: "orders",
          args: [BigInt(escrowId)],
        })
        .catch(() => null);
      if (Array.isArray(rawOrder) && rawOrder.length >= 4) {
        const onChainMission = String(rawOrder[0] ?? "").toLowerCase();
        const onChainOwner = String(rawOrder[1] ?? "").toLowerCase();
        const onChainVendor = String(rawOrder[2] ?? "").toLowerCase();
        const onChainAmount = BigInt(String(rawOrder[3] ?? "0"));
        if (onChainMission !== expected.missionId.toLowerCase()) {
          return { verified: false as const, reason: "On-chain escrow missionId does not match this order." };
        }
        if (expected.owner && onChainOwner !== expected.owner.toLowerCase()) {
          return { verified: false as const, reason: "On-chain escrow owner does not match this order." };
        }
        if (onChainVendor !== expected.vendor.toLowerCase()) {
          return { verified: false as const, reason: "On-chain escrow vendor does not match this order." };
        }
        if (onChainAmount !== expected.amountCents) {
          return { verified: false as const, reason: "On-chain escrow amount does not match this order." };
        }
      } else if (!expected.escrowId) {
        return { verified: false as const, reason: "Cannot link non-fund event to this order without a verified escrow ID." };
      }
    } else if (!expected.escrowId) {
      return { verified: false as const, reason: "Cannot verify unlinked non-fund event without prior EscrowCreated verification." };
    }
  }

  return {
    verified: true as const,
    status: "success" as const,
    blockNumber: Number(receipt.blockNumber),
    network: (cfg.network === "local-evm" ? "local-evm" : "base-sepolia") as "local-evm" | "base-sepolia",
    escrowId,
    eventName: spec.eventName,
    derivedStatus: spec.derivedStatus,
  };
}

/** Verifies an escrow transaction receipt strictly against ProofPayEscrow events and stored order fields. */
export async function verifyTxReceipt(txHash: string, expected: VerifyEscrowExpectation) {
  const cfg = resolveContracts();
  if (!cfg.rpcUrl || cfg.network === "unconfigured") {
    return { verified: false as const, reason: "Contracts not configured." };
  }
  const pub = publicClient(cfg.rpcUrl);
  return verifyEscrowReceiptWithClient(pub as unknown as ReceiptClientLike, cfg, txHash, expected);
}

/** Verifies a MissionRegistry.KillSwitchActivated(owner, ...) receipt for the authenticated owner. */
export async function verifyKillSwitchReceiptWithClient(
  pub: ReceiptClientLike,
  cfg: ContractAddresses,
  txHash: string,
  expectedOwner: string
) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return { verified: false as const, reason: "Invalid kill-switch transaction hash." };
  }
  if (!cfg.MissionRegistry || cfg.network === "unconfigured") {
    return { verified: false as const, reason: "MissionRegistry contract is not configured." };
  }
  let receipt: ReceiptLike | null;
  try {
    receipt = await pub.getTransactionReceipt({ hash: txHash as Hex });
  } catch (e) {
    return { verified: false as const, reason: e instanceof Error ? e.message : "Could not read kill-switch receipt." };
  }
  if (!receipt || receipt.status !== "success") {
    return { verified: false as const, reason: "Kill-switch transaction was not found or reverted." };
  }
  const regAddr = cfg.MissionRegistry.toLowerCase();
  if (!receipt.to || receipt.to.toLowerCase() !== regAddr) {
    return { verified: false as const, reason: "Transaction destination does not match MissionRegistry contract." };
  }
  const logs = receipt.logs.filter((l) => l.address?.toLowerCase() === regAddr);
  for (const l of logs) {
    try {
      const decoded = decodeEventLog({
        abi: CONTRACT_ABIS.MissionRegistry,
        data: l.data,
        topics: l.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === "KillSwitchActivated") {
        const ownerArg = String((decoded.args as unknown as { owner?: string }).owner ?? "").toLowerCase();
        if (ownerArg === expectedOwner.toLowerCase()) {
          return { verified: true as const, blockNumber: Number(receipt.blockNumber), network: cfg.network };
        }
        return { verified: false as const, reason: "KillSwitchActivated owner does not match caller." };
      }
    } catch {
      /* ignore unrelated events */
    }
  }
  return { verified: false as const, reason: "Transaction did not emit MissionRegistry.KillSwitchActivated." };
}

export async function verifyKillSwitchTx(txHash: string, expectedOwner: string) {
  const cfg = resolveContracts();
  if (!cfg.rpcUrl || cfg.network === "unconfigured") {
    return { verified: false as const, reason: "Contracts not configured." };
  }
  const pub = publicClient(cfg.rpcUrl);
  return verifyKillSwitchReceiptWithClient(pub as unknown as ReceiptClientLike, cfg, txHash, expectedOwner);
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
