import { jwtVerify, SignJWT } from "jose";
import { isAddress, verifyMessage, type Address } from "viem";
import type { NextRequest, NextResponse } from "next/server";
import { consumeLoginNonce } from "@/lib/market-store";

/**
 * Sign-In with Ethereum with single-use persistent nonce consumption backed by Postgres/PGlite.
 * Testnet only (Base Sepolia).
 */

export const CHAIN_ID = 84532;

/** Owners buy with agents; vendors sell services. Each login is its own session, even for the same wallet. */
export type Role = "owner" | "vendor";
export const isRole = (v: unknown): v is Role => v === "owner" || v === "vendor";
export type Session = { address: string; role: Role };
const CHALLENGE_COOKIE = "pp_challenge";
const SESSION_COOKIE = "pp_session";
/**
 * Challenge and session tokens are signed with the same secret, so each carries its own audience and each reader
 * insists on the right one. Without this, a sign-in challenge (which anyone can request for ANY address, no signature
 * needed) could be pasted into the session cookie and accepted as a login for that address.
 */
const AUD_CHALLENGE = "proofpay:challenge";
const AUD_SESSION = "proofpay:session";
const CHALLENGE_TTL = 5 * 60;
const SESSION_TTL = 8 * 60 * 60;

function key() {
  const secret = process.env.AUTH_SECRET;
  // Fail closed: no secret, no sign-in.
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is missing or too short");
  return new TextEncoder().encode(secret);
}

const secure = () => process.env.NODE_ENV === "production";

function setCookie(res: NextResponse, name: string, value: string, maxAge: number) {
  res.cookies.set(name, value, { httpOnly: true, secure: secure(), sameSite: "strict", path: "/", maxAge });
}

/** The exact text the wallet shows the user. Domain-bound so a look-alike site can't reuse it. */
export function buildMessage(domain: string, address: string, nonce: string, issuedAt: string, expiresAt: string) {
  return [
    `${domain} wants you to sign in with your Ethereum account:`,
    address,
    "",
    "Sign in to ProofPay (testnet). This does not move funds or cost anything.",
    "",
    `URI: https://${domain}`,
    "Version: 1",
    `Chain ID: ${CHAIN_ID}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expiresAt}`,
  ].join("\n");
}

export async function issueChallenge(res: NextResponse, req: NextRequest, address: string) {
  if (!isAddress(address)) throw new Error("bad address");
  const domain = req.headers.get("host") ?? "";
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const message = buildMessage(
    domain,
    address,
    nonce,
    now.toISOString(),
    new Date(now.getTime() + CHALLENGE_TTL * 1000).toISOString()
  );
  const token = await new SignJWT({ message, nonce, address: address.toLowerCase() })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUD_CHALLENGE)
    .setExpirationTime(`${CHALLENGE_TTL}s`)
    .sign(key());
  setCookie(res, CHALLENGE_COOKIE, token, CHALLENGE_TTL);
  return message;
}

/** Checks the signature against the challenge AND consumes its nonce atomically so challenges cannot be replayed. */
export async function completeSignIn(req: NextRequest, res: NextResponse, signature: string, role: Role = "owner") {
  const challenge = req.cookies.get(CHALLENGE_COOKIE)?.value;
  if (!challenge || !/^0x[0-9a-fA-F]+$/.test(signature)) return null;
  try {
    const { payload } = await jwtVerify(challenge, key(), { algorithms: ["HS256"], audience: AUD_CHALLENGE });
    const address = payload.address as string;
    const message = payload.message as string;
    const nonce = typeof payload.nonce === "string" ? payload.nonce : null;
    if (!nonce) return null;
    const ok = await verifyMessage({ address: address as Address, message, signature: signature as `0x${string}` });
    if (!ok) return null;
    const expiresAtMs = typeof payload.exp === "number" ? payload.exp * 1000 : Date.now() + CHALLENGE_TTL * 1000;
    const fresh = await consumeLoginNonce(nonce, expiresAtMs);
    if (!fresh) return null;
    const token = await new SignJWT({ address, role })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience(AUD_SESSION)
      .setExpirationTime(`${SESSION_TTL}s`)
      .sign(key());
    setCookie(res, SESSION_COOKIE, token, SESSION_TTL);
    // The challenge cookie is cleared AND its nonce cannot be replayed from storage.
    res.cookies.delete(CHALLENGE_COOKIE);
    return address;
  } catch {
    return null;
  }
}

export async function readSession(req: NextRequest): Promise<Session | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"], audience: AUD_SESSION });
    if (typeof payload.address !== "string") return null;
    // Sessions issued before roles existed were owner sessions. (Tokens without the session audience are refused above.)
    return { address: payload.address, role: isRole(payload.role) ? payload.role : "owner" };
  } catch {
    return null;
  }
}

export function endSession(res: NextResponse) {
  res.cookies.delete(SESSION_COOKIE);
}

/** Same wallet, other side of the marketplace: re-issues the session with a different role. No new sign-in needed. */
export async function switchRole(req: NextRequest, res: NextResponse, role: Role): Promise<string | null> {
  const current = await readSession(req);
  if (!current) return null;
  const token = await new SignJWT({ address: current.address, role })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUD_SESSION)
    .setExpirationTime(`${SESSION_TTL}s`)
    .sign(key());
  setCookie(res, SESSION_COOKIE, token, SESSION_TTL);
  return current.address;
}
