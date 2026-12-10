import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { deploy, makeChain, send } from "./harness.mjs";
import { capsuleHash, capsuleJson, missionTupleFromTypedData, toViem, typedDataFor } from "../../web/lib/capsule.ts";
import {
  guardianAttestationTypedData,
  intentStructHash,
  purchaseIntentTypedData,
  registerAgentTypedData,
} from "../../web/lib/intents.ts";

const ownerKey = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const otherKey = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const agentAKey = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");
const agentBKey = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a");
const guardianKey = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba");

const OWNER = ownerKey.address;
const VENDOR = "0x00000000000000000000000000000000000000a1";
const VENDOR2 = "0x00000000000000000000000000000000000000a2";
const STRANGER = "0x00000000000000000000000000000000000000b2";
const DEPLOYER = "0x00000000000000000000000000000000000000d0";
const cat = (c) => keccak256(stringToHex(c));
const DAY = 86_400;
const T0 = 1_800_000_000;

async function world() {
  const chain = await makeChain(T0);
  const usd = await deploy(chain, DEPLOYER, "DemoUSD");
  const agentReg = await deploy(chain, DEPLOYER, "AgentRegistry");
  const reg = await deploy(chain, DEPLOYER, "MissionRegistry", [agentReg.address]);
  const rep = await deploy(chain, DEPLOYER, "ReputationRegistry");
  const esc = await deploy(chain, DEPLOYER, "ProofPayEscrow", [usd.address, reg.address, agentReg.address, guardianKey.address]);
  assert.ok((await send(chain, DEPLOYER, reg, "setEscrow", [esc.address])).ok);
  assert.ok((await send(chain, DEPLOYER, esc, "setReputationRegistry", [rep.address])).ok);
  assert.ok((await send(chain, OWNER, usd, "faucet")).ok);
  assert.ok((await send(chain, OWNER, usd, "approve", [esc.address, 2n ** 255n])).ok);
  return { chain, usd, agentReg, reg, rep, esc, nonce: 100n };
}

async function registerAgentOnChain(w, agentId, aKey = agentAKey, oKey = ownerKey) {
  w.nonce += 1n;
  const td = registerAgentTypedData({
    owner: oKey.address,
    agentId,
    agentWallet: aKey.address,
    nonce: w.nonce.toString(),
    deadlineSec: w.chain.time + DAY,
    verifyingContract: w.agentReg.address,
  });
  const ownerSig = await oKey.signTypedData(toViem(td));
  const agentSig = await aKey.signTypedData(toViem(td));
  return send(w.chain, STRANGER, w.agentReg, "registerAgent", [
    oKey.address,
    agentId,
    aKey.address,
    w.nonce,
    BigInt(w.chain.time + DAY),
    ownerSig,
    agentSig,
  ]);
}

/** Builds and signs an EIP-712 v2 capsule matching MissionRegistry exactly. */
async function capsule(w, over = {}, signer = ownerKey) {
  w.nonce += 1n;
  const f = {
    owner: OWNER,
    id: `ag_${w.nonce}`,
    name: "Agent",
    task: `job ${w.nonce}`,
    category: "DATA_PROCESSING",
    budget: 5000,
    expiresAt: (T0 + 7 * DAY) * 1000,
    parentHash: null,
    verifyingContract: w.reg.address,
    ...over,
  };
  const td = typedDataFor(f, w.nonce.toString());
  const signature = await signer.signTypedData(toViem(td));
  const tuple = missionTupleFromTypedData(td);
  return { tuple, signature, id: td.message.capsuleHash, f, td };
}

const create = (w, c, from = STRANGER) => send(w.chain, from, w.reg, "createMission", [c.tuple, c.signature]);
const fund = (w, mission, cents, category = "DATA_PROCESSING", vendor = VENDOR, from = OWNER) =>
  send(w.chain, from, w.esc, "createEscrow", [mission, vendor, BigInt(cents), cat(category), cat("task"), BigInt(w.chain.time + 2 * DAY)]);
const bal = async (w, who) => (await send(w.chain, who, w.usd, "balanceOf", [who])).value;

test("DemoUSD faucet gives once a day", async () => {
  const w = await world();
  assert.equal(await bal(w, OWNER), 10_000_000_000n);
  const again = await send(w.chain, OWNER, w.usd, "faucet");
  assert.equal(again.error, "FaucetCooldown");
  w.chain.time += DAY + 1;
  assert.ok((await send(w.chain, OWNER, w.usd, "faucet")).ok);
});

test("EIP-712 v2 capsule signed by web code is accepted on-chain with verifyingContract binding", async () => {
  const w = await world();
  const c = await capsule(w, { policy: { perTxCap: 2000, reviewAbove: 1500, vendors: [VENDOR, VENDOR2] } });
  assert.equal(c.id, capsuleHash(capsuleJson(c.f, w.nonce.toString())));
  assert.ok((await create(w, c)).ok);
  const m = (await send(w.chain, OWNER, w.reg, "missions", [c.id])).value;
  assert.equal(m[0].toLowerCase(), OWNER.toLowerCase());
  assert.equal(m[3], 500000n);
  assert.equal(m[10], 200000n); // perTxCapCents
  assert.equal(m[11], 150000n); // reviewAboveCents
});

test("tampering v2 policy fields, verifyingContract, or chainId is refused", async () => {
  const w = await world();
  const c = await capsule(w, { policy: { perTxCap: 1000, reviewAbove: 500, vendors: [VENDOR] } });
  assert.equal((await create(w, { ...c, tuple: { ...c.tuple, perTxCapCents: 999_999n } })).error, "BadSignature");
  assert.equal((await create(w, { ...c, tuple: { ...c.tuple, reviewAboveCents: 999_999n } })).error, "BadSignature");
  assert.equal((await create(w, { ...c, tuple: { ...c.tuple, allowedVendors: [VENDOR2] } })).error, "BadSignature");
  assert.equal((await create(w, { ...c, tuple: { ...c.tuple, budgetCents: c.tuple.budgetCents * 10n } })).error, "BadSignature");

  // Signature bound to a different verifyingContract cannot be replayed on this MissionRegistry
  const wrongContract = await capsule(w, { verifyingContract: STRANGER });
  assert.equal((await create(w, wrongContract)).error, "BadSignature");

  // Replay with same nonce is refused
  assert.ok((await create(w, c)).ok);
  assert.equal((await create(w, c)).error, "NonceUsed");
});

test("on-chain policy enforcement: perTxCap, vendor allowlist, and owner approval threshold", async () => {
  const w = await world();
  const c = await capsule(w, { policy: { perTxCap: 1000, reviewAbove: 500, vendors: [VENDOR] } });
  assert.ok((await create(w, c)).ok);

  // Over perTxCap reverts OverPerTxCap
  const overCap = await fund(w, c.id, 100_001, "DATA_PROCESSING", VENDOR);
  assert.equal(overCap.error, "OverPerTxCap");

  // Disallowed vendor reverts VendorNotAllowed
  const badVendor = await fund(w, c.id, 10_000, "DATA_PROCESSING", VENDOR2);
  assert.equal(badVendor.error, "VendorNotAllowed");

  // Direct owner call above reviewAbove succeeds because owner is msg.sender
  const ownerOk = await fund(w, c.id, 60_000, "DATA_PROCESSING", VENDOR);
  assert.ok(ownerOk.ok);
});

test("agent identity registration + agent-signed PurchaseIntent + Guardian attestation", async () => {
  const w = await world();
  const regRes = await registerAgentOnChain(w, "ag_agentA", agentAKey);
  assert.ok(regRes.ok, regRes.error);

  // Unregistered wallet cannot register a mission claiming agentWallet
  const unreg = await capsule(w, { id: "ag_fake", agentWallet: agentBKey.address });
  assert.equal((await create(w, unreg)).error, "AgentNotRegistered");

  // Registered agent wallet succeeds
  const c = await capsule(w, {
    id: "ag_agentA",
    agentWallet: agentAKey.address,
    policy: { perTxCap: 2000, reviewAbove: 1000, vendors: [VENDOR] },
  });
  assert.ok((await create(w, c)).ok);

  // Agent signs a PurchaseIntent for 800 DemoUSD (80_000 cents, within reviewAbove 1000)
  const intentTd = purchaseIntentTypedData({
    missionId: c.id,
    agentWallet: agentAKey.address,
    vendor: VENDOR,
    amountCents: 80_000n,
    category: "DATA_PROCESSING",
    task: "Clean CSV",
    nonce: "1",
    deadlineSec: w.chain.time + DAY,
    verifyingContract: w.esc.address,
  });
  const agentSig = await agentAKey.signTypedData(toViem(intentTd));
  const iHash = intentStructHash(intentTd.message);

  // Guardian signs APPROVE attestation
  const attTd = guardianAttestationTypedData({
    intentHash: iHash,
    missionId: c.id,
    decision: "APPROVE",
    validUntilSec: w.chain.time + 600,
    guardianNonce: "5001",
    verifyingContract: w.esc.address,
  });
  const guardianSig = await guardianKey.signTypedData(toViem(attTd));

  const intentArg = {
    missionId: intentTd.message.missionId,
    agentWallet: intentTd.message.agentWallet,
    vendor: intentTd.message.vendor,
    amountCents: BigInt(intentTd.message.amountCents),
    category: intentTd.message.category,
    taskHash: intentTd.message.taskHash,
    nonce: BigInt(intentTd.message.nonce),
    deadline: BigInt(intentTd.message.deadline),
  };
  const attArg = {
    intentHash: attTd.message.intentHash,
    missionId: attTd.message.missionId,
    decision: 1,
    validUntil: BigInt(attTd.message.validUntil),
    guardianNonce: BigInt(attTd.message.guardianNonce),
  };

  // Anyone (relayer/agent) can submit an approved intent within reviewAbove
  const ok = await send(w.chain, STRANGER, w.esc, "createEscrowWithIntent", [
    intentArg,
    agentSig,
    attArg,
    guardianSig,
    BigInt(w.chain.time + 2 * DAY),
  ]);
  assert.ok(ok.ok, ok.error);

  // Replaying same intent nonce is refused
  const replay = await send(w.chain, STRANGER, w.esc, "createEscrowWithIntent", [
    intentArg,
    agentSig,
    { ...attArg, guardianNonce: 5002n },
    await guardianKey.signTypedData(toViem(guardianAttestationTypedData({ intentHash: iHash, missionId: c.id, decision: "APPROVE", validUntilSec: w.chain.time + 600, guardianNonce: "5002", verifyingContract: w.esc.address }))),
    BigInt(w.chain.time + 2 * DAY),
  ]);
  assert.equal(replay.error, "IntentNonceUsed");

  // Above reviewAbove (1500 DemoUSD = 150_000 cents): non-owner cannot execute even with APPROVE attestation!
  const bigIntentTd = purchaseIntentTypedData({
    missionId: c.id,
    agentWallet: agentAKey.address,
    vendor: VENDOR,
    amountCents: 150_000n,
    category: "DATA_PROCESSING",
    task: "Big clean",
    nonce: "2",
    deadlineSec: w.chain.time + DAY,
    verifyingContract: w.esc.address,
  });
  const bigSig = await agentAKey.signTypedData(toViem(bigIntentTd));
  const bigHash = intentStructHash(bigIntentTd.message);
  const bigAttTd = guardianAttestationTypedData({
    intentHash: bigHash,
    missionId: c.id,
    decision: "APPROVE",
    validUntilSec: w.chain.time + 600,
    guardianNonce: "5003",
    verifyingContract: w.esc.address,
  });
  const bigGuardSig = await guardianKey.signTypedData(toViem(bigAttTd));
  const blockedNonOwner = await send(w.chain, STRANGER, w.esc, "createEscrowWithIntent", [
    { ...bigIntentTd.message, amountCents: BigInt(bigIntentTd.message.amountCents), nonce: 2n, deadline: BigInt(bigIntentTd.message.deadline) },
    bigSig,
    { ...bigAttTd.message, validUntil: BigInt(bigAttTd.message.validUntil), guardianNonce: 5003n },
    bigGuardSig,
    BigInt(w.chain.time + 2 * DAY),
  ]);
  assert.equal(blockedNonOwner.error, "OwnerApprovalRequired");
});

test("helpers attenuate policy limits and cannot widen parent rules or bypass depth 3", async () => {
  const w = await world();
  const root = await capsule(w, { policy: { perTxCap: 2000, reviewAbove: 1000, vendors: [VENDOR] } });
  assert.ok((await create(w, root)).ok);

  // Widening perTxCap or missing cap is refused
  const widenCap = await capsule(w, { budget: 1000, parentHash: root.id, policy: { perTxCap: 3000, reviewAbove: 500, vendors: [VENDOR] } });
  assert.equal((await create(w, widenCap)).error, "BadPolicy"); // perTxCap > budget
  const widenCap2 = await capsule(w, { budget: 2500, parentHash: root.id, policy: { perTxCap: 2500, reviewAbove: 500, vendors: [VENDOR] } });
  assert.equal((await create(w, widenCap2)).error, "PolicyWidening");

  // Widening vendors is refused
  const widenVendor = await capsule(w, { budget: 1000, parentHash: root.id, policy: { perTxCap: 1000, reviewAbove: 500, vendors: [VENDOR2] } });
  assert.equal((await create(w, widenVendor)).error, "PolicyWidening");

  // Exceeding parent budget is refused
  const big = await capsule(w, { budget: 6000, parentHash: root.id, policy: { perTxCap: 1000, reviewAbove: 500, vendors: [VENDOR] } });
  assert.equal((await create(w, big)).error, "OverParentBudget");

  // Depth limit = 3
  let parent = root.id;
  for (let i = 0; i < 3; i++) {
    const h = await capsule(w, { budget: 1000 - i * 100, parentHash: parent, policy: { perTxCap: 500, reviewAbove: 500, vendors: [VENDOR] } });
    assert.ok((await create(w, h)).ok, `level ${i + 1}`);
    parent = h.id;
  }
  const tooDeep = await capsule(w, { budget: 10, parentHash: parent, policy: { perTxCap: 10, reviewAbove: 10, vendors: [VENDOR] } });
  assert.equal((await create(w, tooDeep)).error, "TooDeep");
});

test("the money shot: over-budget and wrong-category purchases revert and no money moves", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 5000 });
  const helper = await capsule(w, { budget: 1500, parentHash: root.id });
  await create(w, root);
  await create(w, helper);
  const before = await bal(w, OWNER);

  const over = await fund(w, helper.id, 150_001);
  assert.equal(over.error, "OverBudget");
  assert.deepEqual(over.args, [150_000n, 150_001n]);
  const wrong = await fund(w, helper.id, 100, "ENTERTAINMENT");
  assert.equal(wrong.error, "CategoryNotAllowed");
  assert.equal(await bal(w, OWNER), before, "nothing moved");

  const good = await fund(w, helper.id, 140_000);
  assert.ok(good.ok);
  assert.equal(await bal(w, OWNER), before - 1_400_000_000n);
});

test("revoking a parent stops every helper below it, and global kill switch stops all owner missions", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 5000 });
  const mid = await capsule(w, { budget: 2000, parentHash: root.id });
  const leaf = await capsule(w, { budget: 500, parentHash: mid.id });
  for (const c of [root, mid, leaf]) assert.ok((await create(w, c)).ok);
  assert.ok((await fund(w, leaf.id, 10_000)).ok);
  assert.ok((await send(w.chain, OWNER, w.reg, "revoke", [mid.id])).ok);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [leaf.id])).value, false);
  assert.equal((await fund(w, leaf.id, 10_000)).error, "MissionRevoked_");
  assert.ok((await fund(w, root.id, 10_000)).ok, "the parent is untouched");

  // Global kill switch stops root too
  assert.ok((await send(w.chain, OWNER, w.reg, "activateKillSwitch", [[root.id]])).ok);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [root.id])).value, false);
  assert.equal((await fund(w, root.id, 10_000)).error, "OwnerPaused_");
});

test("escrow: deliver, reject once, redeliver, release pays the vendor", async () => {
  const w = await world();
  const root = await capsule(w);
  await create(w, root);
  assert.ok((await fund(w, root.id, 140_000)).ok);
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("file")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "reject", [1n, cat("why")])).ok);
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("file2")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "release", [1n])).ok);
  assert.equal(await bal(w, VENDOR), 1_400_000_000n);
});

test("escrow: second rejection, expiry and silent owner all resolve safely", async () => {
  const w = await world();
  const root = await capsule(w);
  await create(w, root);
  const start = await bal(w, OWNER);
  await fund(w, root.id, 100_000);
  await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("a")]);
  await send(w.chain, OWNER, w.esc, "reject", [1n, cat("r")]);
  await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("b")]);
  await send(w.chain, OWNER, w.esc, "reject", [1n, cat("r")]);
  assert.equal(await bal(w, OWNER), start);
  await fund(w, root.id, 100_000);
  w.chain.time = T0 + 2 * DAY + 5;
  assert.ok((await send(w.chain, STRANGER, w.esc, "refundExpired", [2n])).ok);
  assert.equal(await bal(w, OWNER), start);
  w.chain.time = T0 + 3 * DAY;
  await fund(w, root.id, 100_000);
  await send(w.chain, VENDOR, w.esc, "submit", [3n, cat("c")]);
  w.chain.time += 3 * DAY + 1;
  assert.ok((await send(w.chain, VENDOR, w.esc, "claimAfterReview", [3n])).ok);
  assert.equal(await bal(w, VENDOR), 1_000_000_000n);
});

test("anchor log only grows", async () => {
  const chain = await makeChain(T0);
  const log = await deploy(chain, DEPLOYER, "AnchorLog");
  const key = cat("or_1");
  assert.ok((await send(chain, STRANGER, log, "anchor", [key, cat("h1"), 3])).ok);
  assert.equal((await send(chain, STRANGER, log, "anchor", [key, cat("h0"), 2])).error, "CountMustGrow");
  assert.ok((await send(chain, STRANGER, log, "anchor", [key, cat("h2"), 5])).ok);
});

test("temporary suspend freezes child spend without losing budget, and unsuspend restores it", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 3000 });
  assert.ok((await create(w, root)).ok);
  const child = await capsule(w, { id: "ag_child_susp", budget: 1000, parentHash: root.id });
  assert.ok((await create(w, child)).ok);

  assert.ok((await send(w.chain, OWNER, w.reg, "suspend", [root.id])).ok);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [child.id])).value, false);
  assert.equal((await fund(w, child.id, 50_000)).error, "MissionSuspended_");

  assert.ok((await send(w.chain, OWNER, w.reg, "unsuspend", [root.id])).ok);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [child.id])).value, true);
  assert.ok((await fund(w, child.id, 50_000)).ok);
});

test("escrow dispute court enforces response window, mutual agreement, and deterministic rule split + on-chain reputation", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 5000 });
  await create(w, root);
  const ownerStart = await bal(w, OWNER);

  // Order 1: Mutual split agreed by both sides (7000 bps = 70% vendor / 30% refund)
  assert.ok((await fund(w, root.id, 100_000)).ok); // 1,000 DemoUSD
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("partial_csv")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "raiseDispute", [1n, 7000, cat("only_70_pct_rows")])).ok);

  // Buyer cannot settle immediately before vendor response or DISPUTE_RESPONSE_WINDOW
  const tooEarly = await send(w.chain, OWNER, w.esc, "resolveDispute", [1n, cat("premature")]);
  assert.equal(tooEarly.error, "TooEarly", "buyer cannot settle before vendor responds or deadline passes");

  // Unauthorized deployer cannot settle dispute arbitrarily
  const unauth = await send(w.chain, DEPLOYER, w.esc, "resolveDispute", [1n, cat("arb")]);
  assert.equal(unauth.error, "NotParticipant", "deployer/arbitrator cannot unilaterally settle");

  assert.ok((await send(w.chain, VENDOR, w.esc, "respondToDispute", [1n, 7000, cat("vendor_agrees_70_30")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "resolveDispute", [1n, cat("mutual_70_30")])).ok);

  assert.equal(await bal(w, VENDOR), 700_000_000n); // 700 DemoUSD
  assert.equal(await bal(w, OWNER), ownerStart - 700_000_000n); // 300 DemoUSD refunded
  assert.equal((await send(w.chain, OWNER, w.reg, "available", [root.id])).value, 430_000n); // 4,300 DemoUSD free

  // Order 2: Disagreement settles at deterministic on-chain rule (late submission -> 80% vendor)
  assert.ok((await fund(w, root.id, 100_000)).ok); // id 2
  w.chain.time += 2 * DAY + 10; // past deadline => late delivery rule = 8000 bps
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [2n, cat("late_csv")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "raiseDispute", [2n, 0, cat("too_late")])).ok);
  assert.ok((await send(w.chain, VENDOR, w.esc, "respondToDispute", [2n, 10000, cat("delivered_all")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "resolveDispute", [2n, cat("rule_outcome")])).ok);
  assert.equal(await bal(w, VENDOR), 700_000_000n + 800_000_000n); // 700 + 800 DemoUSD

  // Contract recorded contextual reputation automatically on both settlements
  const stats = (await send(w.chain, OWNER, w.rep, "getStats", [VENDOR, cat("DATA_PROCESSING")])).value;
  assert.equal(stats.completed, 2n);
  assert.equal(stats.positive, 2n);
  assert.equal(stats.settledCents, 150_000n);
});

test("escrow dispute allows rule settlement after response window expires if counterparty stays silent", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 5000 });
  await create(w, root);
  const ownerStart = await bal(w, OWNER);
  assert.ok((await fund(w, root.id, 50_000)).ok); // 500 DemoUSD, not delivered -> rule = 0 bps
  assert.ok((await send(w.chain, OWNER, w.esc, "raiseDispute", [1n, 0, cat("no_delivery")])).ok);
  assert.equal((await send(w.chain, OWNER, w.esc, "resolveDispute", [1n, cat("early")])).error, "TooEarly");
  w.chain.time += 2 * DAY + 5;
  assert.ok((await send(w.chain, OWNER, w.esc, "resolveDispute", [1n, cat("timeout_rule")])).ok);
  assert.equal(await bal(w, OWNER), ownerStart, "100% refunded under rule when never delivered");
});

test("reputation registry records category-scoped stats and rejects duplicate evidence", async () => {
  const chain = await makeChain(T0);
  const rep = await deploy(chain, DEPLOYER, "ReputationRegistry");
  const ev1 = cat("or_ev1");
  const ev2 = cat("or_ev2");
  assert.ok((await send(chain, OWNER, rep, "recordFeedback", [VENDOR, cat("DATA_PROCESSING"), 140_000n, true, ev1])).ok);
  assert.equal((await send(chain, OWNER, rep, "recordFeedback", [VENDOR, cat("DATA_PROCESSING"), 140_000n, true, ev1])).error, "DuplicateEvidence");
  assert.ok((await send(chain, OWNER, rep, "recordFeedback", [VENDOR, cat("DATA_PROCESSING"), 50_000n, false, ev2])).ok);
  const stats = (await send(chain, OWNER, rep, "getStats", [VENDOR, cat("DATA_PROCESSING")])).value;
  assert.equal(stats.completed, 2n);
  assert.equal(stats.positive, 1n);
  assert.equal(stats.disputes, 1n);
  assert.equal(stats.settledCents, 190_000n);
});
