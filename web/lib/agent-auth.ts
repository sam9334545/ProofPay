import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Session } from "@/lib/auth";
import type { Db, StoredAgentToken, StoredVendorToken } from "@/lib/market-store";
import { cleanText } from "@/lib/agents";

const AGENT_TOKEN_PREFIX = "pp_agt_";
const VENDOR_TOKEN_PREFIX = "pp_vnd_";

const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

function safeHashEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export function extractBearerToken(req: { headers: { get(name: string): string | null } }): string | null {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  const raw = auth.slice(7).trim();
  return raw.length > 20 && raw.length <= 200 ? raw : null;
}

export type MintedToken = {
  token: string;
  prefix: string;
  createdAt: number;
  label?: string;
};

export type TokenMeta = {
  active: boolean;
  prefix?: string;
  label?: string;
  createdAt?: number;
  lastUsedAt?: number;
  revokedAt?: number;
};

/** Mints or rotates a single-agent API key for external autonomous buyer agents (raw secret returned once). */
export function mintAgentToken(
  db: Db,
  owner: string,
  agentId: string,
  label?: string,
  now = Date.now()
): { ok: true; data: MintedToken } | { ok: false; status: number; error: string } {
  const agent = db.agents.find((a) => a.id === agentId && a.owner === owner);
  if (!agent) return { ok: false, status: 404, error: "Agent not found." };
  if (agent.status === "revoked") return { ok: false, status: 409, error: "Revoked agents cannot mint API tokens." };

  const prefix = randomBytes(6).toString("hex");
  const secret = randomBytes(24).toString("hex");
  const rawToken = `${AGENT_TOKEN_PREFIX}${prefix}_${secret}`;
  const cleanLabel = cleanText(label ?? "", 40) || undefined;

  db.agentTokens ??= {};
  db.agentTokens[agentId] = {
    agentId,
    owner,
    prefix: `${AGENT_TOKEN_PREFIX}${prefix}`,
    tokenHash: sha256Hex(rawToken),
    ...(cleanLabel ? { label: cleanLabel } : {}),
    createdAt: now,
  };
  return {
    ok: true,
    data: { token: rawToken, prefix: `${AGENT_TOKEN_PREFIX}${prefix}`, createdAt: now, ...(cleanLabel ? { label: cleanLabel } : {}) },
  };
}

export function revokeAgentToken(db: Db, owner: string, agentId: string, now = Date.now()): boolean {
  const entry = db.agentTokens?.[agentId];
  if (!entry || entry.owner !== owner) return false;
  entry.revokedAt = now;
  entry.tokenHash = "";
  return true;
}

export function getAgentTokenMeta(db: Db, owner: string, agentId: string): TokenMeta {
  const entry: StoredAgentToken | undefined = db.agentTokens?.[agentId];
  if (!entry || entry.owner !== owner) return { active: false };
  return {
    active: !entry.revokedAt && Boolean(entry.tokenHash),
    prefix: entry.prefix,
    label: entry.label,
    createdAt: entry.createdAt,
    lastUsedAt: entry.lastUsedAt,
    revokedAt: entry.revokedAt,
  };
}

/** Verifies an external Bearer `pp_agt_...` token and returns scoped owner + agentId. */
export function verifyAgentBearer(
  db: Db,
  rawToken: string,
  now = Date.now()
): { ok: true; owner: string; agentId: string; session: Session } | { ok: false; status: number; error: string } {
  if (!rawToken.startsWith(AGENT_TOKEN_PREFIX)) {
    return { ok: false, status: 401, error: "Invalid agent API token format." };
  }
  const digest = sha256Hex(rawToken);
  const tokens = Object.values(db.agentTokens ?? {});
  for (const entry of tokens) {
    if (!entry.tokenHash || entry.revokedAt) continue;
    if (safeHashEqual(entry.tokenHash, digest)) {
      const agent = db.agents.find((a) => a.id === entry.agentId && a.owner === entry.owner);
      if (!agent) return { ok: false, status: 401, error: "Agent associated with this token no longer exists." };
      entry.lastUsedAt = now;
      return { ok: true, owner: entry.owner, agentId: entry.agentId, session: { address: entry.owner, role: "owner" } };
    }
  }
  return { ok: false, status: 401, error: "Agent API token is invalid or revoked." };
}

/** Mints or rotates a vendor/seller-agent API key (`pp_vnd_...`) for automated service fulfillment. */
export function mintVendorToken(
  db: Db,
  vendorAddress: string,
  label?: string,
  now = Date.now()
): { ok: true; data: MintedToken } | { ok: false; status: number; error: string } {
  const vendor = vendorAddress.toLowerCase();
  const acct = db.accounts.find((a) => a.address === vendor && a.role === "vendor");
  if (!acct) return { ok: false, status: 403, error: "Create a vendor profile before minting a seller agent key." };

  const prefix = randomBytes(6).toString("hex");
  const secret = randomBytes(24).toString("hex");
  const rawToken = `${VENDOR_TOKEN_PREFIX}${prefix}_${secret}`;
  const cleanLabel = cleanText(label ?? "", 40) || undefined;

  db.vendorTokens ??= {};
  db.vendorTokens[vendor] = {
    vendor,
    prefix: `${VENDOR_TOKEN_PREFIX}${prefix}`,
    tokenHash: sha256Hex(rawToken),
    ...(cleanLabel ? { label: cleanLabel } : {}),
    createdAt: now,
  };
  return {
    ok: true,
    data: { token: rawToken, prefix: `${VENDOR_TOKEN_PREFIX}${prefix}`, createdAt: now, ...(cleanLabel ? { label: cleanLabel } : {}) },
  };
}

export function revokeVendorToken(db: Db, vendorAddress: string, now = Date.now()): boolean {
  const entry = db.vendorTokens?.[vendorAddress.toLowerCase()];
  if (!entry) return false;
  entry.revokedAt = now;
  entry.tokenHash = "";
  return true;
}

export function getVendorTokenMeta(db: Db, vendorAddress: string): TokenMeta {
  const entry: StoredVendorToken | undefined = db.vendorTokens?.[vendorAddress.toLowerCase()];
  if (!entry) return { active: false };
  return {
    active: !entry.revokedAt && Boolean(entry.tokenHash),
    prefix: entry.prefix,
    label: entry.label,
    createdAt: entry.createdAt,
    lastUsedAt: entry.lastUsedAt,
    revokedAt: entry.revokedAt,
  };
}

export function verifyVendorBearer(
  db: Db,
  rawToken: string,
  now = Date.now()
): { ok: true; vendor: string; session: Session } | { ok: false; status: number; error: string } {
  if (!rawToken.startsWith(VENDOR_TOKEN_PREFIX)) {
    return { ok: false, status: 401, error: "Invalid seller agent API token format." };
  }
  const digest = sha256Hex(rawToken);
  for (const entry of Object.values(db.vendorTokens ?? {})) {
    if (!entry.tokenHash || entry.revokedAt) continue;
    if (safeHashEqual(entry.tokenHash, digest)) {
      const acct = db.accounts.find((a) => a.address === entry.vendor && a.role === "vendor");
      if (!acct) return { ok: false, status: 401, error: "Vendor account no longer exists." };
      entry.lastUsedAt = now;
      return { ok: true, vendor: entry.vendor, session: { address: entry.vendor, role: "vendor" } };
    }
  }
  return { ok: false, status: 401, error: "Seller agent API token is invalid or revoked." };
}
