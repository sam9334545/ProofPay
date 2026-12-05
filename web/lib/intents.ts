import { encodeAbiParameters, keccak256, parseAbiParameters, stringToHex, type Hex } from "viem";
import { CHAIN_ID, DEFAULT_VERIFYING_CONTRACT } from "./capsule.ts";

/**
 * EIP-712 typed data for AgentRegistry registration, Agent PurchaseIntents, and Guardian Attestations.
 * Matches contracts/src/AgentRegistry.sol and contracts/src/ProofPayEscrow.sol byte-for-byte.
 */

export const AGENT_REGISTRY_TYPES = {
  RegisterAgent: [
    { name: "owner", type: "address" },
    { name: "agentId", type: "string" },
    { name: "agentWallet", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const ESCROW_INTENT_TYPES = {
  PurchaseIntent: [
    { name: "missionId", type: "bytes32" },
    { name: "agentWallet", type: "address" },
    { name: "vendor", type: "address" },
    { name: "amountCents", type: "uint256" },
    { name: "category", type: "bytes32" },
    { name: "taskHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const GUARDIAN_ATTESTATION_TYPES = {
  GuardianAttestation: [
    { name: "intentHash", type: "bytes32" },
    { name: "missionId", type: "bytes32" },
    { name: "decision", type: "uint8" },
    { name: "validUntil", type: "uint256" },
    { name: "guardianNonce", type: "uint256" },
  ],
} as const;

export const INTENT_TYPEHASH = keccak256(
  stringToHex(
    "PurchaseIntent(bytes32 missionId,address agentWallet,address vendor,uint256 amountCents,bytes32 category,bytes32 taskHash,uint256 nonce,uint256 deadline)"
  )
);

export type PurchaseIntentInput = {
  missionId: Hex;
  agentWallet: Hex;
  vendor: Hex;
  amountCents: bigint;
  category: Hex;
  taskHash: Hex;
  nonce: bigint;
  deadline: bigint;
};

export function registerAgentTypedData(p: {
  owner: string;
  agentId: string;
  agentWallet: string;
  nonce: string;
  deadlineSec: number;
  verifyingContract?: string;
}) {
  return {
    domain: {
      name: "ProofPayAgentRegistry",
      version: "2",
      chainId: CHAIN_ID,
      verifyingContract: (p.verifyingContract ?? DEFAULT_VERIFYING_CONTRACT).toLowerCase() as Hex,
    },
    types: { RegisterAgent: [...AGENT_REGISTRY_TYPES.RegisterAgent] },
    primaryType: "RegisterAgent" as const,
    message: {
      owner: p.owner.toLowerCase(),
      agentId: p.agentId,
      agentWallet: p.agentWallet.toLowerCase(),
      nonce: p.nonce,
      deadline: String(p.deadlineSec),
    },
  };
}

export function purchaseIntentTypedData(p: {
  missionId: string;
  agentWallet: string;
  vendor: string;
  amountCents: bigint | string;
  category: string;
  task: string;
  nonce: string;
  deadlineSec: number;
  verifyingContract?: string;
}) {
  const categoryHash = keccak256(stringToHex(p.category));
  const taskHash = keccak256(stringToHex(p.task));
  return {
    domain: {
      name: "ProofPayEscrow",
      version: "2",
      chainId: CHAIN_ID,
      verifyingContract: (p.verifyingContract ?? DEFAULT_VERIFYING_CONTRACT).toLowerCase() as Hex,
    },
    types: { PurchaseIntent: [...ESCROW_INTENT_TYPES.PurchaseIntent] },
    primaryType: "PurchaseIntent" as const,
    message: {
      missionId: p.missionId as Hex,
      agentWallet: p.agentWallet.toLowerCase(),
      vendor: p.vendor.toLowerCase(),
      amountCents: p.amountCents.toString(),
      category: categoryHash,
      taskHash,
      nonce: p.nonce,
      deadline: String(p.deadlineSec),
    },
  };
}

/** Matches ProofPayEscrow._intentStructHash(intent) byte-for-byte. */
export function intentStructHash(m: {
  missionId: string;
  agentWallet: string;
  vendor: string;
  amountCents: string | bigint;
  category: string;
  taskHash: string;
  nonce: string | bigint;
  deadline: string | bigint;
}): Hex {
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters("bytes32, bytes32, address, address, uint256, bytes32, bytes32, uint256, uint256"),
      [
        INTENT_TYPEHASH,
        m.missionId as Hex,
        m.agentWallet as Hex,
        m.vendor as Hex,
        BigInt(m.amountCents),
        m.category as Hex,
        m.taskHash as Hex,
        BigInt(m.nonce),
        BigInt(m.deadline),
      ]
    )
  );
}

export function decisionCodeOf(decision: "BLOCK" | "APPROVE" | "REVIEW"): 0 | 1 | 2 {
  return decision === "APPROVE" ? 1 : decision === "REVIEW" ? 2 : 0;
}

export function guardianAttestationTypedData(p: {
  intentHash: Hex;
  missionId: string;
  decision: "BLOCK" | "APPROVE" | "REVIEW";
  validUntilSec: number;
  guardianNonce: string;
  verifyingContract?: string;
}) {
  return {
    domain: {
      name: "ProofPayEscrow",
      version: "2",
      chainId: CHAIN_ID,
      verifyingContract: (p.verifyingContract ?? DEFAULT_VERIFYING_CONTRACT).toLowerCase() as Hex,
    },
    types: { GuardianAttestation: [...GUARDIAN_ATTESTATION_TYPES.GuardianAttestation] },
    primaryType: "GuardianAttestation" as const,
    message: {
      intentHash: p.intentHash,
      missionId: p.missionId as Hex,
      decision: decisionCodeOf(p.decision),
      validUntil: String(p.validUntilSec),
      guardianNonce: p.guardianNonce,
    },
  };
}
