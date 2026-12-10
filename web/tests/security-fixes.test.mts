import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, keccak256, stringToHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CONTRACT_ABIS } from "../lib/contract-abis.ts";
import type { ContractAddresses } from "../lib/contracts.ts";
import {
  GuardianConfigError,
  guardianAccount,
  guardianKeyStatus,
  readOnChainGuardianStatus,
  readOnChainWalletState,
  signGuardianAttestation,
  verifyEscrowReceiptWithClient,
  verifyKillSwitchReceiptWithClient,
  type ReceiptClientLike,
  type ReceiptLike,
} from "../lib/contract-relay.ts";
import {
  AgentKeySecretError,
  assertNoPlaintextAgentKeys,
  decryptAgentKey,
  encryptAgentKey,
  isEncryptedAgentKey,
  migratePlaintextAgentKeys,
} from "../lib/key-vault.ts";
import { DISPUTE_RESPONSE_WINDOW_MS } from "../lib/court.ts";
import type { Service } from "../lib/market.ts";
import * as ops from "../lib/market-ops.ts";
import { allowPersistent, consumeLoginNonce, dropCache, withDb, type Db } from "../lib/market-store.ts";
import { addSigned, otherAcct, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_750_000_000_000;
const owner = sessionOf(ownerAcct);
const otherOwner = sessionOf(otherAcct);
const VENDOR_ADDR = "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc";
const vendor = { address: VENDOR_ADDR, role: "vendor" as const };
const OTHER_CONTRACT = "0x000000000000000000000000000000000000dead" as Hex;
const ESCROW_ADDR = "0x1111111111111111111111111111111111111111" as Hex;
const MISSION_REG_ADDR = "0x2222222222222222222222222222222222222222" as Hex;
const MISSION_ID = ("0x" + "aa".repeat(32)) as Hex;
const WRONG_MISSION = ("0x" + "bb".repeat(32)) as Hex;

const CFG: ContractAddresses = {
  chainId: 84532,
  network: "local-evm",
  rpcUrl: "http://127.0.0.1:8545",
  ProofPayEscrow: ESCROW_ADDR,
  MissionRegistry: MISSION_REG_ADDR,
};

const emptyDb = (): Db => ({
  version: 1,
  accounts: [],
  agents: [],
  services: [],
  orders: [],
  events: [],
  ledger: null,
  signals: [],
  negotiations: [],
});

async function setupWorld() {
  const db = emptyDb();
  ops.createAccount(db, owner, { org: "Acme Test", contact: "Owner" }, T0);
  ops.createAccount(db, otherOwner, { org: "Other Test", contact: "Other" }, T0);
  ops.createAccount(db, vendor, { org: "Vendor Test", contact: "Ven", category: "DATA_PROCESSING" }, T0);
  const svc = (
    ops.saveService(
      db,
      db.accounts.find((a) => a.address === VENDOR_ADDR)!,
      { title: "Clean CSV", description: "Dataset clean", category: "DATA_PROCESSING", price: 500, turnaroundHours: 24 },
      T0
    ) as { ok: true; data: Service }
  ).data;
  const agent = await addSigned(db, ownerAcct, { task: "Clean data", category: "DATA_PROCESSING", budget: 5000, parentId: null, ttlHours: 48 }, T0);
  return { db, svc, agent };
}

function makeLog(
  eventName: "EscrowCreated" | "Submitted" | "Released" | "Refunded",
  args: Record<string, unknown>,
  address: Hex = ESCROW_ADDR
) {
  const abiItem = CONTRACT_ABIS.ProofPayEscrow.find((x) => x.type === "event" && x.name === eventName);
  if (!abiItem || abiItem.type !== "event") throw new Error(`Missing ABI event ${eventName}`);
  const topics = encodeEventTopics({
    abi: CONTRACT_ABIS.ProofPayEscrow,
    eventName,
    args: args as never,
  }) as Hex[];
  const nonIndexed = abiItem.inputs.filter((inp) => !inp.indexed);
  const data = encodeAbiParameters(
    nonIndexed,
    nonIndexed.map((inp) => args[inp.name])
  );
  return { address, data, topics };
}

function mockClient(receipt: ReceiptLike | null, onChainOrder?: readonly unknown[]): ReceiptClientLike {
  return {
    async getTransactionReceipt() {
      return receipt;
    },
    async readContract() {
      return onChainOrder ?? null;
    },
  };
}

/* ========================================================================== */
/* FIX 1: Prevent fake REAL ON-CHAIN payment verification & kill-switch tx   */
/* ========================================================================== */

test("FIX 1: rejects client-injected onChainEscrow and validates genuine EscrowCreated/Submitted/Released/Refunded receipts", async () => {
  const TX = ("0x" + "12".repeat(32)) as Hex;
  const expected = {
    orderId: "or_test_1",
    phase: "fund" as const,
    missionId: MISSION_ID,
    vendor: VENDOR_ADDR,
    amountCents: BigInt(50_000),
  };

  // 1. Missing receipt
  assert.equal((await verifyEscrowReceiptWithClient(mockClient(null), CFG, TX, expected)).verified, false);

  // 2. Reverted transaction
  const validLog = makeLog("EscrowCreated", {
    id: BigInt(7),
    mission: MISSION_ID,
    vendor: VENDOR_ADDR,
    amountCents: BigInt(50_000),
    taskHash: keccak256(stringToHex("t")),
    deadline: BigInt(9999999999),
  });
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "reverted", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [validLog] }), CFG, TX, expected)).verified,
    false
  );

  // 3. Successful but unrelated plain ETH transfer (to != ProofPayEscrow, no logs)
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: VENDOR_ADDR, blockNumber: BigInt(5), logs: [] }), CFG, TX, expected)).verified,
    false
  );

  // 4. Successful tx to a different contract (even emitting identical event signature!)
  const spoofLog = makeLog("EscrowCreated", {
    id: BigInt(7),
    mission: MISSION_ID,
    vendor: VENDOR_ADDR,
    amountCents: BigInt(50_000),
    taskHash: keccak256(stringToHex("t")),
    deadline: BigInt(9999999999),
  }, OTHER_CONTRACT);
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: OTHER_CONTRACT, blockNumber: BigInt(5), logs: [spoofLog] }), CFG, TX, expected)).verified,
    false
  );

  // 5. Correct contract but incorrect event (Submitted instead of EscrowCreated)
  const submitLog = makeLog("Submitted", { id: BigInt(7), deliverableHash: keccak256(stringToHex("csv")) });
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [submitLog] }), CFG, TX, expected)).verified,
    false
  );

  // 6. Incorrect escrow ID on release
  const relLog = makeLog("Released", { id: BigInt(99), amountCents: BigInt(50_000) });
  assert.equal(
    (
      await verifyEscrowReceiptWithClient(
        mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(6), logs: [relLog] }, [MISSION_ID, owner.address, VENDOR_ADDR, BigInt(50_000)]),
        CFG,
        TX,
        { ...expected, phase: "release", escrowId: "7" }
      )
    ).verified,
    false
  );

  // 7. Incorrect mission ID
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [validLog] }), CFG, TX, { ...expected, missionId: WRONG_MISSION })).verified,
    false
  );

  // 8. Incorrect vendor
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [validLog] }), CFG, TX, { ...expected, vendor: OTHER_CONTRACT })).verified,
    false
  );

  // 9. Incorrect amount
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [validLog] }), CFG, TX, { ...expected, amountCents: BigInt(99_999) })).verified,
    false
  );

  // 10. Incorrect transaction phase (calling submit check against EscrowCreated receipt)
  assert.equal(
    (await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(5), logs: [validLog] }), CFG, TX, { ...expected, phase: "submit" })).verified,
    false
  );

  // 11. Valid EscrowCreated + Released + KillSwitchActivated
  const okFund = await verifyEscrowReceiptWithClient(mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(10), logs: [validLog] }), CFG, TX, expected);
  assert.equal(okFund.verified, true);
  if (okFund.verified) {
    assert.equal(okFund.escrowId, "7");
    assert.equal(okFund.derivedStatus, "FUNDED");
  }

  const okRelease = await verifyEscrowReceiptWithClient(
    mockClient({ status: "success", to: ESCROW_ADDR, blockNumber: BigInt(12), logs: [makeLog("Released", { id: BigInt(7), amountCents: BigInt(50_000) })] }, [MISSION_ID, owner.address, VENDOR_ADDR, BigInt(50_000)]),
    CFG,
    TX,
    { ...expected, phase: "release", escrowId: "7" }
  );
  assert.equal(okRelease.verified, true);
  if (okRelease.verified) assert.equal(okRelease.derivedStatus, "RELEASED");

  // KillSwitch verification refuses unrelated transaction and accepts MissionRegistry.KillSwitchActivated
  const ksFake = await verifyKillSwitchReceiptWithClient(mockClient({ status: "success", to: OTHER_CONTRACT, blockNumber: BigInt(1), logs: [] }), CFG, TX, owner.address);
  assert.equal(ksFake.verified, false);

  const ksEvent = CONTRACT_ABIS.MissionRegistry.find((x) => x.type === "event" && x.name === "KillSwitchActivated");
  if (!ksEvent || ksEvent.type !== "event") throw new Error("Missing KillSwitchActivated ABI");
  const ksTopics = encodeEventTopics({
    abi: CONTRACT_ABIS.MissionRegistry,
    eventName: "KillSwitchActivated",
    args: { owner: owner.address as Hex },
  }) as Hex[];
  const ksData = encodeAbiParameters(
    ksEvent.inputs.filter((inp) => !inp.indexed),
    [BigInt(1700000)]
  );
  const ksReal = await verifyKillSwitchReceiptWithClient(
    mockClient({ status: "success", to: MISSION_REG_ADDR, blockNumber: BigInt(15), logs: [{ address: MISSION_REG_ADDR, data: ksData, topics: ksTopics }] }),
    CFG,
    TX,
    owner.address
  );
  assert.equal(ksReal.verified, true);

  // Also ensure ops.actOnOrder never stores client-passed onChainEscrow
  const { db, svc, agent } = await setupWorld();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean" }, T0 + 10);
  assert.ok(o.ok);
  const funded = ops.actOnOrder(db, owner, o.data.id, "fund", { onChainEscrow: { status: "RELEASED", tx: TX } } as never, T0 + 20);
  assert.ok(funded.ok);
  assert.equal(funded.data.onChainEscrow, undefined, "client cannot inject unverified onChainEscrow");
});

/* ========================================================================== */
/* FIX 2: Fair and enforceable Negotiation Court dispute settlement            */
/* ========================================================================== */

test("FIX 2: enforces vendor response or deadline, mutual equality, rule fallback, and blocks arbitrary split/arbitrator", async () => {
  const { db, svc, agent } = await setupWorld();

  // Order 1: Dispute settled before response -> blocked; disagreeing proposals -> rule outcome; arbitrary override -> rejected
  const o1 = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean" }, T0 + 10);
  assert.ok(o1.ok);
  assert.ok(ops.actOnOrder(db, owner, o1.data.id, "fund", {}, T0 + 20).ok);
  assert.ok(ops.actOnOrder(db, vendor, o1.data.id, "accept", {}, T0 + 30).ok);
  assert.ok(ops.actOnOrder(db, vendor, o1.data.id, "submit", { name: "out.csv", text: "id,name\n1,Sample" }, T0 + 40).ok);

  const disp1 = ops.actOnOrder(db, owner, o1.data.id, "dispute", { reason: "Bad rows", vendorPct: 10 }, T0 + 50);
  assert.ok(disp1.ok);

  // Buyer cannot settle before vendor responds or deadline passes
  const premature = ops.actOnOrder(db, owner, o1.data.id, "dispute_resolve", {}, T0 + 60);
  assert.equal(premature.ok, false);
  assert.equal(db.orders.find((x) => x.id === o1.data.id)?.status, "DISPUTED");
  assert.equal(db.agents.find((a) => a.id === agent.id)?.spent, 500, "invalid settlement leaves balance untouched");

  // Buyer cannot spoof vendor's dispute_respond
  const spoofResp = ops.actOnOrder(db, owner, o1.data.id, "dispute_respond", { text: "Fake vendor", vendorPct: 10 }, T0 + 70);
  assert.equal(spoofResp.ok, false);
  assert.equal(spoofResp.status, 403);

  // Vendor cannot impersonate buyer to call dispute_resolve
  assert.ok(ops.actOnOrder(db, vendor, o1.data.id, "dispute_respond", { text: "Valid CSV", vendorPct: 90 }, T0 + 80).ok);
  const vendorResolve = ops.actOnOrder(db, vendor, o1.data.id, "dispute_resolve", {}, T0 + 90);
  assert.equal(vendorResolve.ok, false);
  assert.equal(vendorResolve.status, 403);

  // Unauthorized arbitrator rejected
  const arbAttempt = ops.actOnOrder(db, owner, o1.data.id, "dispute_resolve", { resolvedBy: "arbitrator" }, T0 + 100);
  assert.equal(arbAttempt.ok, false);
  assert.equal(arbAttempt.status, 403);

  // Buyer cannot choose arbitrary 10% override when proposals disagree (10 vs 90; rule suggested 100%)
  const overrideAttempt = ops.actOnOrder(db, owner, o1.data.id, "dispute_resolve", { vendorPct: 10 }, T0 + 110);
  assert.equal(overrideAttempt.ok, false);
  assert.equal(db.orders.find((x) => x.id === o1.data.id)?.status, "DISPUTED");

  // Settling without client override uses deterministic rule evaluation (100% vendor) and sets resolvedBy = "rule"
  const ruleSettled = ops.actOnOrder(db, owner, o1.data.id, "dispute_resolve", {}, T0 + 120);
  assert.ok(ruleSettled.ok && ruleSettled.data.status === "SPLIT_SETTLED");
  assert.equal(ruleSettled.data.dispute?.resolvedBy, "rule");
  assert.equal(ruleSettled.data.dispute?.vendorPayout, 500);
  assert.equal(ruleSettled.data.dispute?.ownerRefund, 0);

  // Order 2: Mutual settlement when both parties agree to identical split (60% / 60%)
  const o2 = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean 2" }, T0 + 200);
  assert.ok(o2.ok);
  assert.ok(ops.actOnOrder(db, owner, o2.data.id, "fund", {}, T0 + 210).ok);
  assert.ok(ops.actOnOrder(db, vendor, o2.data.id, "accept", {}, T0 + 220).ok);
  assert.ok(ops.actOnOrder(db, vendor, o2.data.id, "submit", { name: "out2.csv", text: "id\n1" }, T0 + 230).ok);
  assert.ok(ops.actOnOrder(db, owner, o2.data.id, "dispute", { reason: "Partial", vendorPct: 60 }, T0 + 240).ok);
  assert.ok(ops.actOnOrder(db, vendor, o2.data.id, "dispute_respond", { text: "Accept 60%", vendorPct: 60 }, T0 + 250).ok);
  const mutual = ops.actOnOrder(db, owner, o2.data.id, "dispute_resolve", {}, T0 + 260);
  assert.ok(mutual.ok);
  assert.equal(mutual.data.dispute?.resolvedBy, "mutual");
  assert.equal(mutual.data.dispute?.vendorPayout, 300);
  assert.equal(mutual.data.dispute?.ownerRefund, 200);

  // Order 3: Buyer CAN settle once responseDeadline expires without vendor response (using rule)
  const o3 = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Never delivered" }, T0 + 300);
  assert.ok(o3.ok);
  assert.ok(ops.actOnOrder(db, owner, o3.data.id, "fund", {}, T0 + 310).ok);
  assert.ok(ops.actOnOrder(db, owner, o3.data.id, "dispute", { reason: "No response", vendorPct: 0 }, T0 + 320).ok);
  const expired = ops.actOnOrder(db, owner, o3.data.id, "dispute_resolve", {}, T0 + 320 + DISPUTE_RESPONSE_WINDOW_MS + 10);
  assert.ok(expired.ok);
  assert.equal(expired.data.dispute?.resolvedBy, "rule");
  assert.equal(expired.data.dispute?.ownerRefund, 500);
});

/* ========================================================================== */
/* FIX 3: Three-stage non-locking anchor processing & stale SENDING recovery  */
/* ========================================================================== */

test("FIX 3: claims SENDING in short lock, sends outside lock, prevents concurrent duplicates, recovers stale claims", async () => {
  const { db, svc, agent } = await setupWorld();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean" }, T0 + 10);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 20).ok);

  // Stage A claim sets SENDING with unique claimToken
  const c1 = ops.claimAnchorJobs(db, o.data.id, T0 + 30);
  assert.equal(c1.claims.length, 1);
  assert.equal(db.anchorJobs?.[0].status, "SENDING");
  assert.ok(db.anchorJobs?.[0].claimToken);

  // Second concurrent worker claiming while SENDING gets 0 jobs (duplicate submission prevented!)
  const c2 = ops.claimAnchorJobs(db, o.data.id, T0 + 35);
  assert.equal(c2.claims.length, 0);

  // Stage B executes outside any DB lock
  let rpcCalls = 0;
  const outcomes = await ops.executeClaimedAnchors(c1.claims, async (_id, headHash, count) => {
    rpcCalls += 1;
    return { tx: ("0x" + "99".repeat(32)) as Hex, block: 42, method: "anchor-log" as const, network: "local-evm" as const, headHash, count };
  });
  assert.equal(rpcCalls, 1);

  // Stage C commits VERIFIED
  assert.equal(ops.commitAnchorResults(db, outcomes, T0 + 40), true);
  assert.equal(db.anchorJobs?.[0].status, "VERIFIED");
  assert.equal(db.orders.find((x) => x.id === o.data.id)?.anchors?.length, 1);

  // Re-committing same outcome is idempotent (ignored, no duplicate anchor)
  assert.equal(ops.commitAnchorResults(db, outcomes, T0 + 45), false);
  assert.equal(db.orders.find((x) => x.id === o.data.id)?.anchors?.length, 1);

  // Simulate abandoned SENDING job -> recovered cleanly after staleMs
  db.anchorJobs![0].status = "SENDING";
  db.anchorJobs![0].claimToken = "abandoned-token";
  db.anchorJobs![0].sendingStartedAt = T0 + 100;
  db.orders.find((x) => x.id === o.data.id)!.anchors = [];

  const recovered = ops.claimAnchorJobs(db, o.data.id, T0 + 200_000, { staleMs: 60_000 });
  assert.equal(recovered.claims.length, 1);
  assert.notEqual(recovered.claims[0].claimToken, "abandoned-token");

  // Old worker returning late with stale token cannot clobber new claim
  const staleCommit = ops.commitAnchorResults(db, [
    { claim: { ...recovered.claims[0], claimToken: "abandoned-token" }, ok: false, error: "stale" },
  ], T0 + 200_005);
  assert.equal(staleCommit, false);
  assert.equal(db.anchorJobs?.[0].status, "SENDING");
});

/* ========================================================================== */
/* FIX 4: AES-256-GCM agent private key encryption, migration & exposure      */
/* ========================================================================== */

test("FIX 4: encrypts agent keys with AES-256-GCM, rejects wrong/tampered/missing secret, migrates plaintext safely, never leaks in exports", async () => {
  const prevSecret = process.env.AGENT_KEY_SECRET;
  const secretA = "super-secret-agent-key-vault-passphrase-a-32bytes";
  const secretB = "different-wrong-agent-key-vault-passphrase-b-32";
  const pk = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

  try {
    // 1. Encrypt with unique IV per operation + decrypt roundtrip
    const e1 = encryptAgentKey(pk, secretA);
    const e2 = encryptAgentKey(pk, secretA);
    assert.ok(isEncryptedAgentKey(e1));
    assert.notEqual(e1.iv, e2.iv, "each encryption uses a fresh random IV");
    assert.notEqual(e1.ct, e2.ct);
    assert.equal(decryptAgentKey(e1, secretA), pk);

    // 2. Wrong secret fails GCM authentication
    assert.throws(() => decryptAgentKey(e1, secretB));

    // 3. Tampered ciphertext fails GCM authentication
    const tampered = { ...e1, ct: Buffer.from("tampered-cipher").toString("base64") };
    assert.throws(() => decryptAgentKey(tampered, secretA));

    // 4. Plaintext refusal + fail closed on missing AGENT_KEY_SECRET
    delete process.env.AGENT_KEY_SECRET;
    assert.throws(() => encryptAgentKey(pk), AgentKeySecretError);
    assert.throws(() => decryptAgentKey(pk as unknown as string, secretA), AgentKeySecretError);

    // 5. Idempotent migration from plaintext -> encrypted + backup check
    process.env.AGENT_KEY_SECRET = secretA;
    const keys: Record<string, string | typeof e1> = { ag_legacy: pk };
    assert.equal(migratePlaintextAgentKeys(keys), true);
    assert.ok(isEncryptedAgentKey(keys.ag_legacy));
    assert.equal(migratePlaintextAgentKeys(keys), false, "migration is idempotent");
    assert.doesNotThrow(() => assertNoPlaintextAgentKeys(keys));
    assert.throws(() => assertNoPlaintextAgentKeys({ bad: pk }), AgentKeySecretError);

    // 6. Export and public serialization never expose private keys
    const { db, svc, agent } = await setupWorld();
    assert.ok(isEncryptedAgentKey(db.agentKeys?.[agent.id]));
    const exported = JSON.stringify(ops.exportData(db, owner, T0));
    const agentsJson = JSON.stringify(ops.listAgents(db, owner.address));
    const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 100, task: "Clean" }, T0 + 10);
    assert.ok(o.ok);
    const decrypted = decryptAgentKey(db.agentKeys![agent.id]!);
    assert.equal(exported.includes(decrypted), false, "export must never contain private keys");
    assert.equal(agentsJson.includes(decrypted), false, "listAgents must never contain private keys");
  } finally {
    if (prevSecret !== undefined) process.env.AGENT_KEY_SECRET = prevSecret;
    else delete process.env.AGENT_KEY_SECRET;
  }
});

/* ========================================================================== */
/* FIX 5: Dedicated GUARDIAN_PRIVATE_KEY (no relayer/ephemeral fallback)      */
/* ========================================================================== */

test("FIX 5: requires dedicated GUARDIAN_PRIVATE_KEY, forbids relayer sharing, detects on-chain mismatch", async () => {
  const prevGuard = process.env.GUARDIAN_PRIVATE_KEY;
  const prevAnchor = process.env.ANCHOR_PRIVATE_KEY;
  const relayerPk = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6";
  const dedicatedPk = "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba";
  const otherAddress = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a").address;

  const sampleIntent = {
    missionId: MISSION_ID,
    agentWallet: VENDOR_ADDR,
    vendor: VENDOR_ADDR,
    amountCents: "50000",
    category: keccak256(stringToHex("DATA_PROCESSING")),
    taskHash: MISSION_ID,
    nonce: "1",
    deadline: "9999999999",
  };

  try {
    process.env.ANCHOR_PRIVATE_KEY = relayerPk;

    // 1. Missing Guardian key refuses attestation cleanly
    delete process.env.GUARDIAN_PRIVATE_KEY;
    assert.equal(guardianKeyStatus().ok, false);
    assert.throws(() => guardianAccount(), GuardianConfigError);
    await assert.rejects(
      () => signGuardianAttestation({ intent: sampleIntent, decision: "APPROVE", validUntilSec: 9999999999, guardianNonce: "1", verifyingContract: ESCROW_ADDR }),
      GuardianConfigError
    );

    // 2. Malformed Guardian key rejected
    process.env.GUARDIAN_PRIVATE_KEY = "not-a-key";
    assert.equal(guardianKeyStatus().ok, false);
    assert.throws(() => guardianAccount(), GuardianConfigError);

    // 3. Relayer key CANNOT be reused as Guardian key
    process.env.GUARDIAN_PRIVATE_KEY = relayerPk;
    const sameKey = guardianKeyStatus();
    assert.equal(sameKey.ok, false);
    assert.match(sameKey.reason ?? "", /independent from the relayer key/i);
    assert.throws(() => guardianAccount(), GuardianConfigError);

    // 4. Dedicated key succeeds & signs validly + detects on-chain mismatch
    process.env.GUARDIAN_PRIVATE_KEY = dedicatedPk;
    const okKey = guardianKeyStatus();
    assert.equal(okKey.ok, true);
    const att = await signGuardianAttestation({
      intent: sampleIntent,
      decision: "APPROVE",
      validUntilSec: 9999999999,
      guardianNonce: "7",
      verifyingContract: ESCROW_ADDR,
    });
    assert.equal(att.signer, privateKeyToAccount(dedicatedPk).address.toLowerCase());

    const mismatch = await readOnChainGuardianStatus(CFG, {
      readContract: async () => otherAddress,
    });
    assert.equal(mismatch.matches, false);
    assert.match(mismatch.mismatchReason ?? "", /does not match/i);

    const aligned = await readOnChainGuardianStatus(CFG, {
      readContract: async () => privateKeyToAccount(dedicatedPk).address,
    });
    assert.equal(aligned.matches, true);
    assert.equal(aligned.mismatchReason, null);
  } finally {
    if (prevGuard !== undefined) process.env.GUARDIAN_PRIVATE_KEY = prevGuard;
    else delete process.env.GUARDIAN_PRIVATE_KEY;
    if (prevAnchor !== undefined) process.env.ANCHOR_PRIVATE_KEY = prevAnchor;
    else delete process.env.ANCHOR_PRIVATE_KEY;
  }
});

/* ========================================================================== */
/* Section 3I: Single-use persistent login nonces & DB rate limits            */
/* ========================================================================== */

test("Section 3I: login nonce replay is rejected across calls and DB rate limiter enforces bounds", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "pp-sec-"));
  const prevDir = process.env.MARKET_DATA_DIR;
  const prevUrl = process.env.DATABASE_URL;
  process.env.MARKET_DATA_DIR = dir;
  process.env.DATABASE_URL = "";
  dropCache();

  try {
    // Wait: verify store initializes cleanly and rejects second use of same nonce
    await withDb(() => undefined);
    const first = await consumeLoginNonce("nonce-123", Date.now() + 300_000, 1_750_000_000_000);
    const replay = await consumeLoginNonce("nonce-123", Date.now() + 300_000, 1_750_000_001_000);
    assert.equal(first, true);
    assert.equal(replay, false, "captured challenge nonce cannot be replayed");

    // Rate limit allows N hits and blocks N+1
    assert.equal(await allowPersistent("test:retry:0x1", 2, 60_000, 1_000), true);
    assert.equal(await allowPersistent("test:retry:0x1", 2, 60_000, 2_000), true);
    assert.equal(await allowPersistent("test:retry:0x1", 2, 60_000, 3_000), false);
    // Allows again after window passes
    assert.equal(await allowPersistent("test:retry:0x1", 2, 60_000, 65_000), true);
  } finally {
    dropCache();
    if (prevDir !== undefined) process.env.MARKET_DATA_DIR = prevDir;
    else delete process.env.MARKET_DATA_DIR;
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    else delete process.env.DATABASE_URL;
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ========================================================================== */
/* Adversarial Audit Tests (owner binding, symmetric disputes, multi-anchor)  */
/* ========================================================================== */

test("AUDIT 1: rejects on-chain owner mismatch and DisputeResolved vendorBps mismatch", async () => {
  const TX = ("0x" + "77".repeat(32)) as Hex;
  const relLog = makeLog("Released", { id: BigInt(9), amountCents: BigInt(50_000) });

  // Matching missionId, vendor, amountCents, BUT owned by another wallet on-chain
  const wrongOwner = await verifyEscrowReceiptWithClient(
    mockClient(
      { status: "success", to: ESCROW_ADDR, blockNumber: BigInt(20), logs: [relLog] },
      [MISSION_ID, OTHER_CONTRACT, VENDOR_ADDR, BigInt(50_000)]
    ),
    CFG,
    TX,
    {
      orderId: "or_audit_1",
      phase: "release",
      escrowId: "9",
      missionId: MISSION_ID,
      owner: owner.address,
      vendor: VENDOR_ADDR,
      amountCents: BigInt(50_000),
    }
  );
  assert.equal(wrongOwner.verified, false, "must reject on-chain escrow belonging to a different owner");

  // Matching DisputeResolved with mismatched vendorBps rejected
  const dispAbi = CONTRACT_ABIS.ProofPayEscrow.find((x) => x.type === "event" && x.name === "DisputeResolved");
  if (!dispAbi || dispAbi.type !== "event") throw new Error("Missing DisputeResolved ABI");
  const dispTopics = encodeEventTopics({ abi: CONTRACT_ABIS.ProofPayEscrow, eventName: "DisputeResolved", args: { id: BigInt(9) } as never }) as Hex[];
  const dispData = encodeAbiParameters(
    dispAbi.inputs.filter((i) => !i.indexed),
    [8000, BigInt(40_000), BigInt(10_000), false, MISSION_ID]
  );
  const badBps = await verifyEscrowReceiptWithClient(
    mockClient(
      { status: "success", to: ESCROW_ADDR, blockNumber: BigInt(21), logs: [{ address: ESCROW_ADDR, data: dispData, topics: dispTopics }] },
      [MISSION_ID, owner.address, VENDOR_ADDR, BigInt(50_000)]
    ),
    CFG,
    TX,
    {
      orderId: "or_audit_1",
      phase: "dispute_resolve",
      escrowId: "9",
      missionId: MISSION_ID,
      owner: owner.address,
      vendor: VENDOR_ADDR,
      amountCents: BigInt(50_000),
      vendorBps: 5000,
    }
  );
  assert.equal(badBps.verified, false, "must reject DisputeResolved whose vendorBps contradicts order");
});

test("AUDIT 2: rejects invalid/NaN percentages, custom resolvedBy spoofs, and fixes vendor-raised mutual settlement", async () => {
  const { db, svc, agent } = await setupWorld();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean vendor-dispute" }, T0 + 10);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 20).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "accept", {}, T0 + 30).ok);

  // Invalid dispute percentages refused cleanly (400)
  for (const badVal of [-5, 120, Number.NaN]) {
    const r = ops.actOnOrder(db, vendor, o.data.id, "dispute", { reason: "Issue", vendorPct: badVal }, T0 + 40);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.status, 400);
  }

  // Vendor raises dispute proposing 75%, owner agrees at 75% -> mutual settlement!
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "dispute", { reason: "Partial delivery agreed", vendorPct: 75 }, T0 + 50).ok);
  const badResp = ops.actOnOrder(db, owner, o.data.id, "dispute_respond", { text: "Bad pct", vendorPct: 105 }, T0 + 60);
  assert.equal(badResp.ok, false);
  if (!badResp.ok) assert.equal(badResp.status, 400);
  assert.equal(ops.actOnOrder(db, owner, o.data.id, "dispute_respond", { text: "Accept 75%", vendorPct: 75 }, T0 + 65).ok, true);

  // Spoofed authority string rejected
  const spoofedAuth = ops.actOnOrder(db, owner, o.data.id, "dispute_resolve", { resolvedBy: "escrow_admin" }, T0 + 70);
  assert.equal(spoofedAuth.ok, false);
  if (!spoofedAuth.ok) assert.equal(spoofedAuth.status, 403);

  const settled = ops.actOnOrder(db, owner, o.data.id, "dispute_resolve", {}, T0 + 80);
  assert.ok(settled.ok && settled.data.status === "SPLIT_SETTLED");
  assert.equal(settled.data.dispute?.resolvedBy, "mutual");
  assert.equal(settled.data.dispute?.vendorPayout, 375);
  assert.equal(settled.data.dispute?.ownerRefund, 125);
});

test("AUDIT 3: queued multi-milestone anchor jobs still verify accurately after subsequent order events advance headHash", async () => {
  const { db, svc, agent } = await setupWorld();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Multi milestone" }, T0 + 10);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 20).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "accept", {}, T0 + 30).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "submit", { name: "out.csv", text: "id\n1" }, T0 + 40).ok);

  // Both ESCROW_FUNDED (count 2) and DELIVERED (count 4) should claim & anchor cleanly without prefix-count failure
  assert.equal(db.anchorJobs?.filter((j) => j.orderId === o.data.id).length, 2);
  const { claims } = ops.claimAnchorJobs(db, o.data.id, T0 + 50);
  assert.equal(claims.length, 2, "both milestone prefixes must verify validly even after newer events arrive");
  const outcomes = await ops.executeClaimedAnchors(claims, async (_id, headHash, count) => ({
    tx: keccak256(stringToHex(`${headHash}:${count}`)),
    block: count,
    method: "anchor-log" as const,
    network: "local-evm" as const,
    headHash,
    count,
  }));
  assert.equal(ops.commitAnchorResults(db, outcomes, T0 + 60), true);
  assert.equal(db.anchorJobs?.every((j) => j.status === "VERIFIED"), true);
});

test("UI/WALLET BALANCE: readOnChainWalletState returns explicit error without 0 fallback and reads owner/agent independently", async () => {
  const ownerAddr = "0x1111111111111111111111111111111111111111";
  const agentAddr = "0x2222222222222222222222222222222222222222";
  const savedEnv = {
    CONTRACT_RPC_URL: process.env.CONTRACT_RPC_URL,
    NEXT_PUBLIC_CONTRACT_RPC_URL: process.env.NEXT_PUBLIC_CONTRACT_RPC_URL,
    DEMO_USD_ADDRESS: process.env.DEMO_USD_ADDRESS,
    PROOF_PAY_ESCROW_ADDRESS: process.env.PROOF_PAY_ESCROW_ADDRESS,
    MISSION_REGISTRY_ADDRESS: process.env.MISSION_REGISTRY_ADDRESS,
  };

  try {
    // 1. Unreachable RPC must return ok: false, never 0
    process.env.CONTRACT_RPC_URL = "http://127.0.0.1:1";
    process.env.NEXT_PUBLIC_CONTRACT_RPC_URL = "";
    const unreachable = await readOnChainWalletState(ownerAddr, undefined, agentAddr);
    assert.equal(unreachable.available, false);
    assert.equal(unreachable.ownerWallet.ok, false);
    assert.equal(unreachable.agentWallet?.ok, false);
    assert.ok(!("balance" in unreachable.ownerWallet), "failed owner wallet state must not fabricate a numeric 0 balance");

    // 2. Spin up minimal EVM JSON-RPC server: owner balance succeeds (5,000.25 tokens = 5000250000n), agent call fails
    let failAgentCall = true;
    const server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { id: number; method: string; params?: Array<{ data?: string }> };
      const data = body.params?.[0]?.data?.toLowerCase() ?? "";
      // eth_call for balanceOf(owner) -> contains 1111...; allowance -> 0xdd62ed3e; balanceOf(agent) -> contains 2222...
      if (body.method === "eth_call" && data.startsWith("0x70a08231") && data.includes("1111111111111111111111111111111111111111")) {
        const encoded = encodeAbiParameters([{ type: "uint256" }], [BigInt(5_000_250_000)]); // 5,000.25 with 6 decimals
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: encoded }));
        return;
      }
      if (body.method === "eth_call" && data.startsWith("0x70a08231") && data.includes("2222222222222222222222222222222222222222")) {
        if (failAgentCall) {
          res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "simulated agent read failure" } }));
          return;
        }
        const encoded = encodeAbiParameters([{ type: "uint256" }], [BigInt(125_500_000)]); // 125.5 with 6 decimals
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: encoded }));
        return;
      }
      const zero = encodeAbiParameters([{ type: "uint256" }], [BigInt(0)]);
      res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: zero }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as { port: number }).port;

    try {
      process.env.CONTRACT_RPC_URL = `http://127.0.0.1:${port}`;
      process.env.DEMO_USD_ADDRESS = "0x3333333333333333333333333333333333333333";
      process.env.PROOF_PAY_ESCROW_ADDRESS = "0x4444444444444444444444444444444444444444";
      process.env.MISSION_REGISTRY_ADDRESS = "0x5555555555555555555555555555555555555555";

      const partial = await readOnChainWalletState(ownerAddr, undefined, agentAddr);
      assert.equal(partial.available, true);
      assert.equal(partial.ownerWallet.ok, true);
      if (partial.ownerWallet.ok) assert.equal(partial.ownerWallet.balance, 5000.25);
      assert.equal(partial.agentWallet?.ok, false, "failed agent balance read must stay ok:false independently of owner");

      failAgentCall = false;
      const bothOk = await readOnChainWalletState(ownerAddr, undefined, agentAddr);
      assert.equal(bothOk.ownerWallet.ok, true);
      assert.equal(bothOk.agentWallet?.ok, true);
      if (bothOk.agentWallet?.ok) assert.equal(bothOk.agentWallet.balance, 125.5);
    } finally {
      server.close();
    }
  } finally {
    process.env.CONTRACT_RPC_URL = savedEnv.CONTRACT_RPC_URL;
    process.env.NEXT_PUBLIC_CONTRACT_RPC_URL = savedEnv.NEXT_PUBLIC_CONTRACT_RPC_URL;
    process.env.DEMO_USD_ADDRESS = savedEnv.DEMO_USD_ADDRESS;
    process.env.PROOF_PAY_ESCROW_ADDRESS = savedEnv.PROOF_PAY_ESCROW_ADDRESS;
    process.env.MISSION_REGISTRY_ADDRESS = savedEnv.MISSION_REGISTRY_ADDRESS;
  }
});
