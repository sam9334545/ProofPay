import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * AES-256-GCM Key Vault for server-custodied demo/MVP agent signing keys.
 *
 * Modular boundary so future deployments can swap this custody store for
 * agent-owned local wallets or cloud KMS/HSM signers without changing callers.
 */
export type EncryptedAgentKey = {
  v: 1;
  alg: "aes-256-gcm";
  iv: string;  // base64 (12 bytes)
  tag: string; // base64 (16 bytes)
  ct: string;  // base64
};

export type StoredAgentKeyEntry = string | EncryptedAgentKey;

const KEY_HEX_RE = /^(?:0x)?([0-9a-fA-F]{64})$/;
const PK_HEX_RE = /^0x[0-9a-fA-F]{64}$/;
const HKDF_SALT = Buffer.from("proofpay-agent-key-vault-salt-v1", "utf8");
const HKDF_INFO = Buffer.from("proofpay-aes-256-gcm-agent-key-v1", "utf8");

export class AgentKeySecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentKeySecretError";
  }
}

export function isEncryptedAgentKey(v: unknown): v is EncryptedAgentKey {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    o.v === 1 &&
    o.alg === "aes-256-gcm" &&
    typeof o.iv === "string" &&
    typeof o.tag === "string" &&
    typeof o.ct === "string"
  );
}

/** Validates and derives an exact 256-bit encryption key from AGENT_KEY_SECRET. Fails closed if missing or weak. */
export function deriveAgentVaultKey(secretOverride?: string): Buffer {
  const raw = (secretOverride ?? process.env.AGENT_KEY_SECRET ?? "").trim();
  if (!raw) {
    throw new AgentKeySecretError(
      "AGENT_KEY_SECRET is not configured. Refusing to encrypt, decrypt, or fall back to plaintext agent private keys."
    );
  }
  const hexMatch = KEY_HEX_RE.exec(raw);
  if (hexMatch) {
    return Buffer.from(hexMatch[1], "hex");
  }
  if (raw.length < 32) {
    throw new AgentKeySecretError(
      "AGENT_KEY_SECRET is too short (must be at least 32 characters or 64 hex chars)."
    );
  }
  return Buffer.from(hkdfSync("sha256", Buffer.from(raw, "utf8"), HKDF_SALT, HKDF_INFO, 32));
}

export function encryptAgentKey(privateKey: string, secretOverride?: string): EncryptedAgentKey {
  if (!PK_HEX_RE.test(privateKey)) {
    throw new Error("Invalid secp256k1 private key format.");
  }
  const key = deriveAgentVaultKey(secretOverride);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKey, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ct: encrypted.toString("base64"),
  };
}

export function decryptAgentKey(entry: StoredAgentKeyEntry, secretOverride?: string): `0x${string}` {
  const key = deriveAgentVaultKey(secretOverride);
  if (typeof entry === "string") {
    throw new AgentKeySecretError(
      "Refusing to use unencrypted plaintext agent key without prior encrypted migration."
    );
  }
  if (!isEncryptedAgentKey(entry)) {
    throw new Error("Malformed encrypted agent key envelope.");
  }
  const iv = Buffer.from(entry.iv, "base64");
  const tag = Buffer.from(entry.tag, "base64");
  const ct = Buffer.from(entry.ct, "base64");
  if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) {
    throw new Error("Corrupted encrypted agent key parameters.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  if (!PK_HEX_RE.test(decrypted)) {
    throw new Error("Decrypted agent key failed format validation.");
  }
  return decrypted as `0x${string}`;
}

/**
 * Idempotently migrates any legacy plaintext 0x-hex keys in db.agentKeys to AES-256-GCM envelopes.
 * Fails closed when plaintext keys are present and AGENT_KEY_SECRET is missing or invalid.
 * Returns true if any keys were migrated.
 */
export function migratePlaintextAgentKeys(
  agentKeys: Record<string, StoredAgentKeyEntry> | undefined,
  secretOverride?: string
): boolean {
  if (!agentKeys || typeof agentKeys !== "object") return false;
  let migrated = false;
  for (const [agentId, entry] of Object.entries(agentKeys)) {
    if (isEncryptedAgentKey(entry)) continue;
    if (typeof entry === "string" && PK_HEX_RE.test(entry)) {
      agentKeys[agentId] = encryptAgentKey(entry, secretOverride);
      migrated = true;
    } else if (entry !== undefined) {
      throw new Error(`Invalid stored agent key format for agent ${agentId}.`);
    }
  }
  return migrated;
}

/** Ensures no plaintext private keys exist in a map before persisting to storage. */
export function assertNoPlaintextAgentKeys(agentKeys: Record<string, StoredAgentKeyEntry> | undefined): void {
  if (!agentKeys) return;
  for (const [agentId, entry] of Object.entries(agentKeys)) {
    if (!isEncryptedAgentKey(entry)) {
      throw new AgentKeySecretError(
        `Refusing to persist non-encrypted agent key entry for agent ${agentId}.`
      );
    }
  }
}
