import { privateKeyToAccount } from "viem/accounts";
import type { Agent, Draft } from "../lib/agents.ts";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";

/** Fixed test wallets (the well-known hardhat accounts #1 and #2). Never use these for anything real. */
export const ownerAcct = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
export const otherAcct = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");

type Acct = typeof ownerAcct;
export const sessionOf = (a: Acct, role: "owner" | "vendor" = "owner") => ({ address: a.address.toLowerCase(), role });

/** Signs an agent's limits the way a wallet would: ask for the typed data, sign it, hand it back. */
export async function signAgent(db: Db, acct: Acct, agentId: string, now: number): Promise<Agent> {
  const s = sessionOf(acct);
  const req = ops.signingRequest(db, s, agentId, now);
  if (!req.ok) throw new Error(req.error);
  const { domain, types, message } = req.data.typedData;
  const signature = await acct.signTypedData({
    domain,
    types,
    primaryType: "MissionCapsule",
    message: { ...message, owner: message.owner as `0x${string}`, parentCapsuleHash: message.parentCapsuleHash as `0x${string}`, capsuleHash: message.capsuleHash as `0x${string}`, budgetCents: BigInt(message.budgetCents), expiresAt: BigInt(message.expiresAt), nonce: BigInt(message.nonce) },
  });
  const done = await ops.submitSignature(db, s, agentId, signature, now);
  if (!done.ok) throw new Error(done.error);
  return done.data;
}

/** Creates an agent and signs it. */
export async function addSigned(db: Db, acct: Acct, draft: Draft, now: number): Promise<Agent> {
  const made = ops.addAgent(db, acct.address.toLowerCase(), draft, "manual", now);
  if (!made.ok) throw new Error(made.error);
  return signAgent(db, acct, made.data.id, now);
}
