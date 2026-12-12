import { keccak256, recoverTypedDataAddress, stringToHex, type Hex } from "viem";
import { canonical } from "./hashchain.ts";
import type { Policy } from "./agents.ts";

/**
 * The Mission Capsule: the owner's signed statement of what one agent may do.
 * Supports EIP-712 v2 (with policy fields, agentWallet, and verifyingContract domain binding)
 * as well as backward-compatible verification of legacy v1 capsules.
 * Pure and import-light on purpose: the same code runs on the server, in the browser and in tests.
 */

export const CHAIN_ID = 84532; // Base Sepolia
export const ZERO32: Hex = `0x${"0".repeat(64)}`;
export const ZERO_ADDR: Hex = `0x${"0".repeat(40)}`;
export const DEFAULT_VERIFYING_CONTRACT: Hex = "0x0000000000000000000000000000000000000001";

export const SCHEMA = "proofpay.mission-capsule/v1";
export const SCHEMA_V2 = "proofpay.mission-capsule/v2";

/** Legacy v1 domain (no verifyingContract). Retained only for checking pre-v2 capsules. */
export const DOMAIN = { name: "ProofPay", version: "1", chainId: CHAIN_ID } as const;

export function defaultVerifyingContract(): Hex {
  const env = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_MISSION_REGISTRY_ADDRESS || process.env?.MISSION_REGISTRY_ADDRESS : undefined;
  return env && /^0x[0-9a-fA-F]{40}$/.test(env) ? (env.toLowerCase() as Hex) : DEFAULT_VERIFYING_CONTRACT;
}

export function domainV2(verifyingContract: string = defaultVerifyingContract()) {
  return {
    name: "ProofPay",
    version: "2",
    chainId: CHAIN_ID,
    verifyingContract: verifyingContract.toLowerCase() as Hex,
  } as const;
}

/** Legacy v1 types. */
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

/** EIP-712 v2 types: includes agentWallet, perTxCapCents, reviewAboveCents, and allowedVendors on-chain. */
export const TYPES_V2 = {
  MissionCapsule: [
    { name: "owner", type: "address" },
    { name: "agentId", type: "string" },
    { name: "agentWallet", type: "address" },
    { name: "name", type: "string" },
    { name: "category", type: "string" },
    { name: "budgetCents", type: "uint256" },
    { name: "perTxCapCents", type: "uint256" },
    { name: "reviewAboveCents", type: "uint256" },
    { name: "allowedVendors", type: "address[]" },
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
  /** Optional spending rules. In v2, these are also enforced on-chain via typed data. */
  policy?: Policy;
  /** Agent's own signing wallet address (or ZERO_ADDR if none). */
  agentWallet?: string;
  /** Whether this agent may create child helpers. Defaults to true. */
  delegationAllowed?: boolean;
  /** MissionRegistry contract address bound into EIP-712 v2 domain. */
  verifyingContract?: string;
  /** Defaults to "2" for all newly signed capsules. */
  version?: "1" | "2";
};

export type StoredCapsule = {
  json: string;
  hash: string;
  signature: string;
  signer: string;
  nonce: string;
  signedAt: number;
  parentHash: string | null;
  version?: "1" | "2";
  verifyingContract?: string;
  agentWallet?: string;
  /**
   * Set only on a helper's capsule that its parent agent signed by itself (autonomous delegation).
   * It is the parent's agent wallet, which the owner registered with a wallet signature.
   */
  delegatedBy?: string;
};

export const centsOf = (n: number | undefined): bigint => (n !== undefined && Number.isFinite(n) && n > 0 ? BigInt(Math.round(n * 100)) : BigInt(0));
export const budgetCents = (budget: number) => BigInt(Math.round(budget * 100));
export const newNonce = () => BigInt("0x" + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")).toString();

export function isLegacyCapsule(c: Pick<StoredCapsule, "version" | "json"> | undefined | null): boolean {
  if (!c) return false;
  if (c.version === "2") return false;
  if (c.version === "1") return true;
  return !c.json.includes(`"${SCHEMA_V2}"`);
}

function normVendors(vendors?: string[]): string[] {
  return [...new Set((vendors ?? []).map((v) => v.toLowerCase().trim()).filter((v) => /^0x[0-9a-f]{40}$/.test(v)))].sort();
}

/** The private capsule document. Its hash is inside the signed data, so changing any word breaks the signature. */
export function capsuleJson(f: CapsuleFields, nonce: string): string {
  if (f.version === "1") {
    return canonical({
      schema: SCHEMA,
      capsuleId: f.id,
      owner: f.owner.toLowerCase(),
      agent: { id: f.id, name: f.name },
      task: { description: f.task },
      spending: { maxBudgetCents: budgetCents(f.budget).toString() },
      scope: { allowedCategories: [f.category] },
      time: { expiresAt: f.expiresAt },
      delegation: { allowed: f.delegationAllowed !== false, parentCapsuleHash: f.parentHash ?? ZERO32 },
      ...(f.policy && Object.keys(f.policy).length ? { policy: f.policy } : {}),
      nonce,
    });
  }
  const agentWallet = (f.agentWallet || ZERO_ADDR).toLowerCase();
  const vc = (f.verifyingContract || defaultVerifyingContract()).toLowerCase();
  const vendors = normVendors(f.policy?.vendors);
  return canonical({
    schema: SCHEMA_V2,
    capsuleId: f.id,
    verifyingContract: vc,
    owner: f.owner.toLowerCase(),
    agent: { id: f.id, name: f.name, wallet: agentWallet },
    task: { description: f.task },
    spending: {
      maxBudgetCents: budgetCents(f.budget).toString(),
      perTxCapCents: centsOf(f.policy?.perTxCap).toString(),
      reviewAboveCents: centsOf(f.policy?.reviewAbove).toString(),
    },
    scope: { allowedCategories: [f.category], allowedVendors: vendors },
    time: { expiresAt: f.expiresAt },
    delegation: { allowed: f.delegationAllowed !== false, parentCapsuleHash: f.parentHash ?? ZERO32 },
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
  if (f.version === "1") {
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
        delegationAllowed: f.delegationAllowed !== false,
        nonce,
        capsuleHash: hash,
      },
    };
  }
  const vc = (f.verifyingContract || defaultVerifyingContract()).toLowerCase();
  const agentWallet = (f.agentWallet || ZERO_ADDR).toLowerCase();
  const vendors = normVendors(f.policy?.vendors);
  return {
    domain: domainV2(vc),
    types: { MissionCapsule: [...TYPES_V2.MissionCapsule] },
    primaryType: "MissionCapsule" as const,
    message: {
      owner: f.owner,
      agentId: f.id,
      agentWallet,
      name: f.name,
      category: f.category,
      budgetCents: budgetCents(f.budget).toString(),
      perTxCapCents: centsOf(f.policy?.perTxCap).toString(),
      reviewAboveCents: centsOf(f.policy?.reviewAbove).toString(),
      allowedVendors: vendors,
      expiresAt: Math.floor(f.expiresAt / 1000).toString(),
      parentCapsuleHash: (f.parentHash ?? ZERO32) as string,
      delegationAllowed: f.delegationAllowed !== false,
      nonce,
      capsuleHash: hash,
    },
  };
}

export type WireTypedData = ReturnType<typeof typedDataFor>;
export type AnyTypedData = {
  domain: Record<string, unknown>;
  types: Record<string, readonly { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
};

/** MetaMask wants the domain type listed explicitly. */
export function forWallet<T extends AnyTypedData>(td: T) {
  const eip712Domain = [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    ...("verifyingContract" in td.domain && td.domain.verifyingContract ? [{ name: "verifyingContract", type: "address" }] : []),
  ];
  return { ...td, types: { EIP712Domain: eip712Domain, ...td.types } };
}

const UINT_FIELDS = new Set([
  "budgetCents",
  "perTxCapCents",
  "reviewAboveCents",
  "amountCents",
  "expiresAt",
  "nonce",
  "deadline",
  "validUntil",
  "guardianNonce",
]);

/** viem wants real bigints for uint256 fields. Works for MissionCapsule v1/v2, RegisterAgent, PurchaseIntent, and GuardianAttestation. */
export function toViem(td: AnyTypedData) {
  const msg: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(td.message)) {
    if (UINT_FIELDS.has(k) && (typeof v === "string" || typeof v === "number")) {
      msg[k] = BigInt(v);
    } else {
      msg[k] = v;
    }
  }
  return {
    domain: td.domain as Record<string, unknown>,
    types: td.types as Record<string, readonly { name: string; type: string }[]>,
    primaryType: td.primaryType,
    message: msg,
  };
}

/** Builds the Solidity struct tuple expected by MissionRegistry.createMission(Capsule, signature). */
export function missionTupleFromTypedData(td: WireTypedData) {
  const m = td.message as Record<string, unknown>;
  const vendors = Array.isArray(m.allowedVendors) ? (m.allowedVendors as string[]).map((v) => v as Hex) : [];
  return {
    owner: String(m.owner) as Hex,
    agentId: String(m.agentId),
    agentWallet: String(m.agentWallet || ZERO_ADDR) as Hex,
    name: String(m.name),
    category: String(m.category),
    budgetCents: BigInt(String(m.budgetCents)),
    perTxCapCents: BigInt(String(m.perTxCapCents ?? "0")),
    reviewAboveCents: BigInt(String(m.reviewAboveCents ?? "0")),
    allowedVendors: vendors,
    expiresAt: BigInt(String(m.expiresAt)),
    parentCapsuleHash: String(m.parentCapsuleHash) as Hex,
    delegationAllowed: Boolean(m.delegationAllowed),
    nonce: BigInt(String(m.nonce)),
    capsuleHash: String(m.capsuleHash) as Hex,
  };
}

/** Who signed this typed data? Returns the lowercase address, or null if the signature is malformed. */
export async function recoverSigner(td: AnyTypedData, signature: string): Promise<string | null> {
  try {
    return (await recoverTypedDataAddress({ ...(toViem(td) as Parameters<typeof recoverTypedDataAddress>[0]), signature: signature as Hex })).toLowerCase();
  } catch {
    return null;
  }
}

export type CapsuleCheck = { ok: boolean; reason: string | null };

function fieldsForStored(f: CapsuleFields, c: StoredCapsule): CapsuleFields {
  const version: "1" | "2" = isLegacyCapsule(c) ? "1" : "2";
  return {
    ...f,
    version,
    verifyingContract: c.verifyingContract ?? f.verifyingContract,
    agentWallet: c.agentWallet ?? f.agentWallet,
  };
}

/**
 * Full check: the stored document still hashes to what was signed, still matches the agent's current limits,
 * and the signature recovers to the owner. Handles both v2 and legacy v1 capsules cleanly.
 */
export async function verifyCapsule(f: CapsuleFields, c: StoredCapsule, opts?: { parentWallet?: string }): Promise<CapsuleCheck> {
  const intact = capsuleIntact(f, c);
  if (!intact.ok) return intact;
  const eff = fieldsForStored(f, c);
  const signer = await recoverSigner(typedDataFor(eff, c.nonce), c.signature);
  if (!signer) return { ok: false, reason: "The signature is malformed." };
  if (c.delegatedBy) {
    // A helper signed by its parent agent: valid only if that is exactly the parent's registered agent wallet.
    if (!opts?.parentWallet || c.delegatedBy.toLowerCase() !== opts.parentWallet.toLowerCase() || signer !== c.delegatedBy.toLowerCase()) {
      return { ok: false, reason: "This helper was not signed by its parent agent's wallet." };
    }
  } else if (signer !== f.owner.toLowerCase()) return { ok: false, reason: "The signature was not made by the owner's wallet." };
  if (c.signer.toLowerCase() !== signer) return { ok: false, reason: "The recorded signer does not match the signature." };
  return { ok: true, reason: null };
}

/** Quick synchronous half of the check: used on every purchase. Detects edited limits or documents. */
export function capsuleIntact(f: CapsuleFields, c: StoredCapsule | undefined | null): CapsuleCheck {
  if (!c) return { ok: false, reason: "The owner has not signed this agent's limits yet." };
  const eff = fieldsForStored(f, c);
  const json = capsuleJson(eff, c.nonce);
  if (json !== c.json) return { ok: false, reason: "The agent's limits no longer match what the owner signed." };
  if (capsuleHash(json) !== c.hash) return { ok: false, reason: "The signed document was changed." };
  const byParent = !!c.delegatedBy && c.signer.toLowerCase() === c.delegatedBy.toLowerCase();
  if (!byParent && c.signer.toLowerCase() !== f.owner.toLowerCase()) return { ok: false, reason: "The signer is not the owner." };
  return { ok: true, reason: null };
}

/** Plain-English version shown before anyone signs. */
export function plainSummary(f: Pick<CapsuleFields, "name" | "budget" | "expiresAt" | "parentHash" | "policy" | "delegationAllowed">, categoryLabel: string, money: string): string {
  const until = new Date(f.expiresAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const p = f.policy;
  const rules = [
    p?.perTxCap !== undefined ? `no single purchase above ${p.perTxCap.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "",
    p?.reviewAbove !== undefined ? `your approval for anything above ${p.reviewAbove.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "",
    p?.vendors?.length ? `only ${p.vendors.length} approved vendor${p.vendors.length > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  const deleg = f.parentHash
    ? " It is a helper, so it can never exceed its parent's limits."
    : f.delegationAllowed === false
      ? " It cannot hire helpers."
      : " It can hire helpers, but their limits can only be smaller.";
  return `${f.name} may spend up to ${money} on ${categoryLabel} until ${until}.${rules.length ? ` Rules: ${rules.join(", ")}.` : ""}${deleg} It cannot buy anything else.`;
}

/**
 * Exports a signed Mission Capsule as a W3C Verifiable Credential 2.0-compatible JSON envelope
 * with did:pkh issuer and EIP-712 proof metadata (design-compatible representation per SKILL §7.5).
 */
export function capsuleToW3CVC(c: StoredCapsule, chainId = CHAIN_ID) {
  let doc: Record<string, unknown> = {};
  try {
    doc = JSON.parse(c.json) as Record<string, unknown>;
  } catch {
    doc = {};
  }
  const owner = c.signer.toLowerCase();
  const didOwner = `did:pkh:eip155:${chainId}:${owner}`;
  return {
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    id: `urn:proofpay:capsule:${c.hash}`,
    type: ["VerifiableCredential", "ProofPayMissionCapsule"],
    issuer: didOwner,
    validFrom: new Date(c.signedAt).toISOString(),
    ...(typeof doc.expiresAt === "number" ? { validUntil: new Date(doc.expiresAt * 1000).toISOString() } : {}),
    credentialSubject: {
      id: c.agentWallet ? `did:pkh:eip155:${chainId}:${c.agentWallet.toLowerCase()}` : undefined,
      schema: isLegacyCapsule(c) ? SCHEMA : SCHEMA_V2,
      ...doc,
    },
    proof: {
      type: "Eip712Signature2024",
      created: new Date(c.signedAt).toISOString(),
      proofPurpose: "assertionMethod",
      verificationMethod: `${didOwner}#eip155`,
      eip712Domain: c.version === "2" || c.verifyingContract ? domainV2(c.verifyingContract) : DOMAIN,
      capsuleHash: c.hash,
      nonce: c.nonce,
      proofValue: c.signature,
    },
  };
}
