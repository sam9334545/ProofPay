import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { SignJWT } from "jose";

/**
 * The sign-in challenge (anyone can request one for ANY address, no signature needed) and the session cookie are signed
 * with the same secret. A challenge pasted into the session cookie must never log anyone in.
 * The honest path (the browser demo wallet / MetaMask signing the challenge) must keep working.
 */
process.env.AUTH_SECRET = "auth-token-test-secret-at-least-32-characters";
process.env.DATABASE_URL = "";
process.env.MARKET_DATA_DIR = mkdtempSync(join(tmpdir(), "pp-auth-"));
const { issueChallenge, completeSignIn, readSession, switchRole } = await import("../lib/auth.ts");
const { dropCache } = await import("../lib/market-store.ts");

type Jar = Record<string, string>;
type AuthReq = Parameters<typeof readSession>[0];
type AuthRes = Parameters<typeof issueChallenge>[0];
const jarOf = () => {
  const jar: Jar = {};
  const res = { cookies: { set: (n: string, v: string) => void (jar[n] = v), delete: (n: string) => void delete jar[n] } } as unknown as AuthRes;
  return { jar, res };
};
const reqWith = (cookies: Jar) => ({
  headers: { get: () => "localhost" },
  cookies: { get: (n: string) => (cookies[n] ? { value: cookies[n] } : undefined) },
}) as unknown as AuthReq;
const secret = new TextEncoder().encode(process.env.AUTH_SECRET);

test("a challenge token for someone else's address is not a session", async () => {
  const victim = "0x000000000000000000000000000000000000dEaD";
  const { jar, res } = jarOf();
  await issueChallenge(res, reqWith({}), victim);
  assert.ok(jar.pp_challenge, "the challenge is issued without any proof of ownership (by design)");
  assert.equal(await readSession(reqWith({ pp_session: jar.pp_challenge })), null);
});

test("a session token cannot be used as a sign-in challenge", async () => {
  const me = privateKeyToAccount(generatePrivateKey());
  // Build a session-shaped token and present it where a challenge belongs.
  const session = await new SignJWT({ address: me.address, role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("proofpay:session")
    .setExpirationTime("5m")
    .sign(secret);
  const out = jarOf();
  assert.equal(await completeSignIn(reqWith({ pp_challenge: session }), out.res, "0x" + "11".repeat(65)), null);
  assert.equal(out.jar.pp_session, undefined);
});

test("tokens with no audience (older cookies or hand-made ones) are refused as sessions", async () => {
  const bare = await new SignJWT({ address: "0x000000000000000000000000000000000000dEaD", role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("5m")
    .sign(secret);
  assert.equal(await readSession(reqWith({ pp_session: bare })), null);
});

test("the real sign-in (demo wallet or MetaMask style) still works end to end, and so does role switching", async () => {
  dropCache();
  try {
    const wallet = privateKeyToAccount(generatePrivateKey());
    const issue = jarOf();
    const message = await issueChallenge(issue.res, reqWith({}), wallet.address);
    const signature = await wallet.signMessage({ message });

    const done = jarOf();
    const address = await completeSignIn(reqWith({ pp_challenge: issue.jar.pp_challenge }), done.res, signature, "vendor");
    assert.equal(address?.toLowerCase(), wallet.address.toLowerCase());
    const session = await readSession(reqWith({ pp_session: done.jar.pp_session }));
    assert.equal(session?.address.toLowerCase(), wallet.address.toLowerCase());
    assert.equal(session?.role, "vendor");

    // The same challenge cannot be replayed.
    const replay = jarOf();
    assert.equal(await completeSignIn(reqWith({ pp_challenge: issue.jar.pp_challenge }), replay.res, signature, "owner"), null);

    // Switching sides re-issues a valid session.
    const sw = jarOf();
    assert.ok(await switchRole(reqWith({ pp_session: done.jar.pp_session }), sw.res, "owner"));
    assert.equal((await readSession(reqWith({ pp_session: sw.jar.pp_session })))?.role, "owner");
  } finally {
    dropCache();
    rmSync(process.env.MARKET_DATA_DIR!, { recursive: true, force: true });
  }
});
