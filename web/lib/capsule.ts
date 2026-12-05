import { keccak256, recoverTypedDataAddress, stringToHex, type Hex } from "viem";
import { canonical } from "./hashchain.ts";
import type { Policy } from "./agents.ts";

/**
 * The Mission Capsule: the owner's signed statement of what one agent may do.
 * EIP-712 typed data, so the wallet shows readable fields (not hex) and anyone can recover the signer.
 * Pure and import-light on purpose: the same code runs on the server, in the browser and in tests.
 */

export const CHAIN_ID = 84532; // Base Sepolia
export const SCHEMA = "proofpay.mission-capsule/v1";
export const DOMAIN = { name: "ProofPay", version: "1", chainId: CHAIN_ID } as const;
export const ZERO32: Hex = `0x${"0".repeat(64)}`;

export const TYPES = {
  MissionCapsule: [
    { name: "owner", type: "address" },
    { name: "agentId", type: "string" },
    { name: "name", type: "string" },
    { name: "category", type: "string" },
    { name: "budgetCents", type: "uint256" },
    { name: "expiresAt", type: "uint256" },
    { name: "parentCapsuleHash", type: "bytes32" },
    { name: "delegationAllowed", type: "bool" },
    { name: "nonce", type: "uint256" },
    { name: "capsuleHash", type: "bytes32" },
  ],
} as const;

/** What the signature covers. `task` stays private: only its hash goes into the typed data. */
export type CapsuleFields = {
  owner: string;
  id: string;
  name: string;
  task: string;
  category: string;
  budget: number;
  /** Milliseconds since 1970 (as the rest of the app stores it). */
  expiresAt: number;
  parentHash: string | null;
  /** Optional spending rules. Covered by the signature through the capsule hash. */
  policy?: Policy;
};

export type StoredCapsule = { json: string; hash: string; signature: string; signer: string; nonce: string; signedAt: number; parentHash: string | null };

export const budgetCents = (budget: number) => BigInt(Math.round(budget * 100));
export const newNonce = () => BigInt("0x" + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")).toString();

/** The private capsule document. Its hash is inside the signed data, so changing any word breaks the signature. */
export function capsuleJson(f: CapsuleFields, nonce: string): string {
  return canonical({
    schema: SCHEMA,
    capsuleId: f.id,
    owner: f.owner.toLowerCase(),
    agent: { id: f.id, name: f.name },
    task: { description: f.task },
    spending: { maxBudgetCents: budgetCents(f.budget).toString() },
    scope: { allowedCategories: [f.category] },
    time: { expiresAt: f.expiresAt },
    delegation: { allowed: true, parentCapsuleHash: f.parentHash ?? ZERO32 },
    ...(f.policy && Object.keys(f.policy).length ? { policy: f.policy } : {}),
    nonce,
  });
}

export const capsuleHash = (json: string): Hex => keccak256(stringToHex(json));

/** The exact typed data a wallet is asked to sign. Numbers are strings so it survives JSON and MetaMask. */
export function typedDataFor(f: CapsuleFields, nonce: string) {
  return typedDataWithHash(f, nonce, capsuleHash(capsuleJson(f, nonce)));
}

/** Same typed data, built from an already-known document hash. Lets a public page re-check a signature without ever seeing the private task text. */
export function typedDataWithHash(f: Omit<CapsuleFields, "task">, nonce: string, hash: string) {
  return {
    domain: { ...DOMAIN },
    types: { MissionCapsule: [...TYPES.MissionCapsule] },
    primaryType: "MissionCapsule" as const,
    message: {
      owner: f.owner,
      agentId: f.id,
      name: f.name,
      category: f.category,
      budgetCents: budgetCents(f.budget).toString(),
      expiresAt: Math.floor(f.expiresAt / 1000).toString(),
      parentCapsuleHash: (f.parentHash ?? ZERO32) as string,
      delegationAllowed: true,
      nonce,
      capsuleHash: hash,
    },
  };
}

export type WireTypedData = ReturnType<typeof typedDataFor>;

/** MetaMask wants the domain type listed explicitly. */
export const forWallet = (td: WireTypedData) => ({ ...td, types: { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }], ...td.types } });

/** viem wants real bigints. */
export function toViem(td: WireTypedData) {
  const m = td.message;
  return {
    domain: td.domain,
    types: { MissionCapsule: [...TYPES.MissionCapsule] },
    primaryType: "MissionCapsule" as const,
    message: { ...m, owner: m.owner as Hex, parentCapsuleHash: m.parentCapsuleHash as Hex, capsuleHash: m.capsuleHash as Hex, budgetCents: BigInt(m.budgetCents), expiresAt: BigInt(m.expiresAt), nonce: BigInt(m.nonce) },
  };
}

/** Who signed this typed data? Returns the lowercase address, or null if the signature is malformed. */
export async function recoverSigner(td: WireTypedData, signature: string): Promise<string | null> {
  try {
    return (await recoverTypedDataAddress({ ...toViem(td), signature: signature as Hex })).toLowerCase();
  } catch {
    return null;
  }
}

export type CapsuleCheck = { ok: boolean; reason: string | null };

/**
 * Full check: the stored document still hashes to what was signed, still matches the agent's current limits,
 * and the signature recovers to the owner.
 */
export async function verifyCapsule(f: CapsuleFields, c: StoredCapsule): Promise<CapsuleCheck> {
  const intact = capsuleIntact(f, c);
  if (!intact.ok) return intact;
  const signer = await recoverSigner(typedDataFor(f, c.nonce), c.signature);
  if (!signer) return { ok: false, reason: "The signature is malformed." };
  if (signer !== f.owner.toLowerCase()) return { ok: false, reason: "The signature was not made by the owner's wallet." };
  if (c.signer.toLowerCase() !== signer) return { ok: false, reason: "The recorded signer does not match the signature." };
  return { ok: true, reason: null };
}

/** Quick synchronous half of the check: used on every purchase. Detects edited limits or documents. */
export function capsuleIntact(f: CapsuleFields, c: StoredCapsule | undefined | null): CapsuleCheck {
  if (!c) return { ok: false, reason: "The owner has not signed this agent's limits yet." };
  const json = capsuleJson(f, c.nonce);
  if (json !== c.json) return { ok: false, reason: "The agent's limits no longer match what the owner signed." };
  if (capsuleHash(json) !== c.hash) return { ok: false, reason: "The signed document was changed." };
  if (c.signer.toLowerCase() !== f.owner.toLowerCase()) return { ok: false, reason: "The signer is not the owner." };
  return { ok: true, reason: null };
}

/** Plain-English version shown before anyone signs. */
export function plainSummary(f: Pick<CapsuleFields, "name" | "budget" | "expiresAt" | "parentHash" | "policy">, categoryLabel: string, money: string): string {
  const until = new Date(f.expiresAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const p = f.policy;
  const rules = [
    p?.perTxCap !== undefined ? `no single purchase above ${p.perTxCap.toLocaleString("en-US")}` : "",
    p?.reviewAbove !== undefined ? `your approval for anything above ${p.reviewAbove.toLocaleString("en-US")}` : "",
    p?.vendors?.length ? `only ${p.vendors.length} approved vendor${p.vendors.length > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  return `${f.name} may spend up to ${money} on ${categoryLabel} until ${until}.${rules.length ? ` Rules: ${rules.join(", ")}.` : ""}${f.parentHash ? " It is a helper, so it can never exceed its parent's limits." : " It can hire helpers, but their limits can only be smaller."} It cannot buy anything else.`;
}
