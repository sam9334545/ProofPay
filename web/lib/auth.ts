import { jwtVerify, SignJWT } from "jose";
import { isAddress, verifyMessage, type Address } from "viem";
import type { NextRequest, NextResponse } from "next/server";

/**
 * Sign-In with Ethereum, stateless: no database, no stored passwords.
 * The challenge and the session are both signed cookies, so nothing here can
 * go down with a third-party service. Testnet only (Base Sepolia).
 */

export const CHAIN_ID = 84532;
const CHALLENGE_COOKIE = "pp_challenge";
const SESSION_COOKIE = "pp_session";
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
  const token = await new SignJWT({ message, address: address.toLowerCase() })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${CHALLENGE_TTL}s`)
    .sign(key());
  setCookie(res, CHALLENGE_COOKIE, token, CHALLENGE_TTL);
  return message;
}

/** Checks the signature against the challenge this browser was given, then starts a session. */
export async function completeSignIn(req: NextRequest, res: NextResponse, signature: string) {
  const challenge = req.cookies.get(CHALLENGE_COOKIE)?.value;
  if (!challenge || !/^0x[0-9a-fA-F]+$/.test(signature)) return null;
  try {
    const { payload } = await jwtVerify(challenge, key(), { algorithms: ["HS256"] });
    const address = payload.address as string;
    const message = payload.message as string;
    const ok = await verifyMessage({ address: address as Address, message, signature: signature as `0x${string}` });
    if (!ok) return null;
    const token = await new SignJWT({ address })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(`${SESSION_TTL}s`)
      .sign(key());
    setCookie(res, SESSION_COOKIE, token, SESSION_TTL);
    // The challenge is single use.
    res.cookies.delete(CHALLENGE_COOKIE);
    return address;
  } catch {
    return null;
  }
}

export async function readSession(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return typeof payload.address === "string" ? payload.address : null;
  } catch {
    return null;
  }
}

export function endSession(res: NextResponse) {
  res.cookies.delete(SESSION_COOKIE);
}

/**
 * Demo sign-in: a throwaway address with a real signed session cookie, so the API
 * routes (including the voice ones that spend OpenAI credit) are always behind a session.
 * Callers must rate limit; the address owns nothing and signs nothing.
 */
export async function issueDemoSession(res: NextResponse) {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const address = "0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const token = await new SignJWT({ address, demo: true })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${SESSION_TTL}s`)
    .sign(key());
  setCookie(res, SESSION_COOKIE, token, SESSION_TTL);
  return address;
}
