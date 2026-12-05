import { decodeErrorResult, encodeFunctionData, keccak256, stringToHex, type Hex } from "viem";
import { CONTRACT_ABIS } from "./contract-abis.ts";

/**
 * Shared contract helpers, error decoders, and unsigned transaction builders.
 * Works both on the server and in the browser (never holds private keys).
 */

export type ContractAddresses = {
  chainId: number;
  network: "base-sepolia" | "local-evm" | "unconfigured";
  rpcUrl?: string;
  DemoUSD?: Hex;
  AgentRegistry?: Hex;
  MissionRegistry?: Hex;
  ProofPayEscrow?: Hex;
  AnchorLog?: Hex;
  ReputationRegistry?: Hex;
  guardianSigner?: Hex;
};

export const UNITS_PER_CENT = BigInt(10_000);
export const ALL_CONTRACT_ABIS = [
  ...CONTRACT_ABIS.DemoUSD,
  ...CONTRACT_ABIS.AgentRegistry,
  ...CONTRACT_ABIS.MissionRegistry,
  ...CONTRACT_ABIS.ProofPayEscrow,
  ...CONTRACT_ABIS.AnchorLog,
  ...CONTRACT_ABIS.ReputationRegistry,
];

export const centsFromAmount = (amount: number) => BigInt(Math.round(amount * 100));
export const tokenUnitsFromAmount = (amount: number) => centsFromAmount(amount) * UNITS_PER_CENT;
export const categoryHash = (category: string): Hex => keccak256(stringToHex(category));
export const taskHashOf = (task: string): Hex => keccak256(stringToHex(task));

const formatCents = (v: unknown) => {
  const n = Number(v ?? 0) / 100;
  return Number.isFinite(n) ? `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} DemoUSD` : String(v);
};

/** Maps raw EVM custom-error hex or viem error into a plain-English ProofPay reason. */
export function decodeContractError(err: unknown): { name: string; reason: string; raw?: string } {
  const e = err as { data?: string; cause?: { data?: string; raw?: string }; shortMessage?: string; message?: string };
  const hex =
    (typeof e?.data === "string" && e.data.startsWith("0x") ? e.data : undefined) ??
    (typeof e?.cause?.data === "string" && e.cause.data.startsWith("0x") ? e.cause.data : undefined) ??
    (typeof e?.cause?.raw === "string" && e.cause.raw.startsWith("0x") ? e.cause.raw : undefined) ??
    extractHexError(e?.message ?? e?.shortMessage ?? "");

  if (hex && hex.length >= 10) {
    try {
      const d = decodeErrorResult({ abi: ALL_CONTRACT_ABIS, data: hex as Hex });
      return { name: d.errorName, reason: explainError(d.errorName, d.args ?? []), raw: hex };
    } catch {
      /* fall through */
    }
  }
  const msg = e?.shortMessage || e?.message || "Contract execution failed.";
  for (const name of [
    "OverBudget",
    "OverPerTxCap",
    "VendorNotAllowed",
    "OwnerApprovalRequired",
    "CategoryNotAllowed",
    "MissionRevoked_",
    "MissionSuspended_",
    "AlreadySuspended",
    "NotSuspended",
    "NotParticipant",
    "BadSplitBps",
    "DuplicateEvidence",
    "OwnerPaused_",
    "MissionExpired",
    "PolicyWidening",
    "DelegationNotAllowed",
    "AgentNotRegistered",
    "BadAgentSignature",
    "BadGuardianSignature",
    "BadSignature",
    "NonceUsed",
    "FaucetCooldown",
  ]) {
    if (msg.includes(name)) return { name, reason: explainError(name, []) };
  }
  return { name: "ContractRevert", reason: msg };
}

function extractHexError(msg: string): string | undefined {
  const m = msg.match(/0x[0-9a-fA-F]{8,}/);
  return m?.[0];
}

export function explainError(name: string, args: readonly unknown[]): string {
  switch (name) {
    case "OverBudget":
      return `On-chain revert (OverBudget): only ${formatCents(args[0])} left, tried to spend ${formatCents(args[1])}.`;
    case "OverPerTxCap":
      return `On-chain revert (OverPerTxCap): per-purchase cap is ${formatCents(args[0])}, tried ${formatCents(args[1])}.`;
    case "VendorNotAllowed":
      return `On-chain revert (VendorNotAllowed): vendor ${String(args[0] ?? "")} is not on the signed allowlist.`;
    case "OwnerApprovalRequired":
    case "OwnerConfirmationRequired":
      return `On-chain revert (${name}): purchase exceeds owner approval threshold (${formatCents(args[0])}) and requires owner wallet confirmation.`;
    case "CategoryNotAllowed":
      return "On-chain revert (CategoryNotAllowed): purchase category does not match the signed Mission Capsule.";
    case "MissionRevoked_":
      return "On-chain revert (MissionRevoked_): this mission or one of its ancestors has been revoked.";
    case "MissionSuspended_":
      return "On-chain revert (MissionSuspended_): this mission or one of its ancestors is temporarily suspended.";
    case "AlreadySuspended":
      return "On-chain revert (AlreadySuspended): this mission is already suspended.";
    case "NotSuspended":
      return "On-chain revert (NotSuspended): this mission is not suspended.";
    case "NotParticipant":
      return "On-chain revert (NotParticipant): only the order owner or vendor may raise a dispute.";
    case "BadSplitBps":
      return "On-chain revert (BadSplitBps): split basis points must be 0..10000.";
    case "DuplicateEvidence":
      return "On-chain revert (DuplicateEvidence): reputation feedback already recorded for this evidence hash.";
    case "OwnerPaused_":
      return "On-chain revert (OwnerPaused_): owner emergency kill switch is active.";
    case "MissionExpired":
      return "On-chain revert (MissionExpired): this mission's authorization has expired.";
    case "PolicyWidening":
      return `On-chain revert (PolicyWidening): helper cannot widen parent rule (${String(args[0] ?? "policy")}).`;
    case "DelegationNotAllowed":
      return "On-chain revert (DelegationNotAllowed): parent mission does not permit creating helpers.";
    case "AgentNotRegistered":
      return "On-chain revert (AgentNotRegistered): agent wallet is not registered and active in AgentRegistry.";
    case "BadAgentSignature":
      return "On-chain revert (BadAgentSignature): PurchaseIntent signature does not match the agent wallet.";
    case "BadGuardianSignature":
      return "On-chain revert (BadGuardianSignature): Guardian attestation signature is invalid.";
    case "GuardianBlocked":
      return "On-chain revert (GuardianBlocked): Guardian attestation blocked this intent.";
    case "BadSignature":
      return "On-chain revert (BadSignature): EIP-712 signature does not recover to the owner.";
    case "NonceUsed":
    case "IntentNonceUsed":
    case "GuardianNonceUsed":
      return `On-chain revert (${name}): replay detected — nonce was already used.`;
    case "FaucetCooldown":
      return "On-chain revert (FaucetCooldown): DemoUSD faucet can only be claimed once every 24 hours.";
    case "WrongState":
      return "On-chain revert (WrongState): escrow order is not in the required state for this action.";
    case "NotOrderOwner":
    case "NotMissionOwner":
      return `On-chain revert (${name}): caller is not the mission/order owner.`;
    case "NotVendor":
      return "On-chain revert (NotVendor): caller is not the escrow vendor.";
    default:
      return `On-chain revert (${name}).`;
  }
}

/** Unsigned transaction builders so MetaMask or DemoWallet can execute any step directly. */
export const txBuilders = {
  faucet: (usdAddress: Hex) => ({
    to: usdAddress,
    data: encodeFunctionData({ abi: CONTRACT_ABIS.DemoUSD, functionName: "faucet", args: [] }),
  }),
  approveEscrow: (usdAddress: Hex, escrowAddress: Hex, amountUnits: bigint) => ({
    to: usdAddress,
    data: encodeFunctionData({ abi: CONTRACT_ABIS.DemoUSD, functionName: "approve", args: [escrowAddress, amountUnits] }),
  }),
  createEscrow: (
    escrowAddress: Hex,
    p: { missionId: Hex; vendor: Hex; amount: number; category: string; task: string; deadlineSec: number }
  ) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "createEscrow",
      args: [p.missionId, p.vendor, centsFromAmount(p.amount), categoryHash(p.category), taskHashOf(p.task), BigInt(p.deadlineSec)],
    }),
  }),
  submitDelivery: (escrowAddress: Hex, onChainOrderId: bigint, deliverableSha256Hex: Hex) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "submit",
      args: [onChainOrderId, deliverableSha256Hex],
    }),
  }),
  releaseEscrow: (escrowAddress: Hex, onChainOrderId: bigint) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "release",
      args: [onChainOrderId],
    }),
  }),
  rejectEscrow: (escrowAddress: Hex, onChainOrderId: bigint, reason: string) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "reject",
      args: [onChainOrderId, taskHashOf(reason)],
    }),
  }),
  refundExpired: (escrowAddress: Hex, onChainOrderId: bigint) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "refundExpired",
      args: [onChainOrderId],
    }),
  }),
  claimAfterReview: (escrowAddress: Hex, onChainOrderId: bigint) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "claimAfterReview",
      args: [onChainOrderId],
    }),
  }),
  revokeMission: (registryAddress: Hex, missionId: Hex) => ({
    to: registryAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "revoke",
      args: [missionId],
    }),
  }),
  suspendMission: (registryAddress: Hex, missionId: Hex) => ({
    to: registryAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "suspend",
      args: [missionId],
    }),
  }),
  unsuspendMission: (registryAddress: Hex, missionId: Hex) => ({
    to: registryAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "unsuspend",
      args: [missionId],
    }),
  }),
  raiseDispute: (escrowAddress: Hex, onChainOrderId: bigint, proposedVendorBps: number, evidenceText: string) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "raiseDispute",
      args: [onChainOrderId, proposedVendorBps, taskHashOf(evidenceText)],
    }),
  }),
  respondToDispute: (escrowAddress: Hex, onChainOrderId: bigint, proposedVendorBps: number, evidenceText: string) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "respondToDispute",
      args: [onChainOrderId, proposedVendorBps, taskHashOf(evidenceText)],
    }),
  }),
  resolveDispute: (escrowAddress: Hex, onChainOrderId: bigint, rationaleText: string) => ({
    to: escrowAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "resolveDispute",
      args: [onChainOrderId, taskHashOf(rationaleText)],
    }),
  }),
  activateKillSwitch: (registryAddress: Hex, missionIds: Hex[]) => ({
    to: registryAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "activateKillSwitch",
      args: [missionIds],
    }),
  }),
  resumeKillSwitch: (registryAddress: Hex) => ({
    to: registryAddress,
    data: encodeFunctionData({
      abi: CONTRACT_ABIS.MissionRegistry,
      functionName: "resumeFromKillSwitch",
      args: [],
    }),
  }),
};
