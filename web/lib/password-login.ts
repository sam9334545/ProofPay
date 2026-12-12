import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { decryptAgentKey, encryptAgentKey, type EncryptedAgentKey } from "@/lib/key-vault";
import type { Db } from "@/lib/market-store";

/**
 * ID and password sign-in. Each ID owns one test wallet, made on the server and stored encrypted, so the same
 * account works on any computer. The password is never stored, only its scrypt hash. These are test-network keys
 * holding no real money; a production version would not let the server hold wallets.
 */
export type Login = { id: string; salt: string; hash: string; key: EncryptedAgentKey; address: string; createdAt: number };

const hashOf = (password: string, salt: string) => scryptSync(password, salt, 32).toString("hex");
export const cleanId = (raw: unknown) => (typeof raw === "string" ? raw.trim().toLowerCase() : "");

export function passwordLogin(db: Db, mode: "signup" | "login", rawId: unknown, rawPassword: unknown, now: number): { ok: true; key: `0x${string}` } | { ok: false; status: number; error: string } {
  const id = cleanId(rawId);
  const password = typeof rawPassword === "string" ? rawPassword : "";
  if (!/^[a-z0-9._-]{3,30}$/.test(id)) return { ok: false, status: 400, error: "Your ID needs 3 to 30 letters or numbers." };
  if (password.length < 8 || password.length > 100) return { ok: false, status: 400, error: "Your password needs at least 8 characters." };
  const logins = (db.logins ??= []);
  const found = logins.find((l) => l.id === id);
  if (mode === "signup") {
    if (found) return { ok: false, status: 409, error: "That ID is taken. Pick another, or log in." };
    const key = generatePrivateKey();
    const salt = randomBytes(16).toString("hex");
    logins.push({ id, salt, hash: hashOf(password, salt), key: encryptAgentKey(key), address: privateKeyToAccount(key).address.toLowerCase(), createdAt: now });
    return { ok: true, key };
  }
  // Always do the hashing, so a wrong ID takes as long as a wrong password.
  const given = Buffer.from(hashOf(password, found?.salt ?? "none"), "hex");
  if (!found || !timingSafeEqual(given, Buffer.from(found.hash, "hex"))) return { ok: false, status: 401, error: "Wrong ID or password." };
  return { ok: true, key: decryptAgentKey(found.key) };
}
