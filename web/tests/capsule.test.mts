import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN_ID, DOMAIN, ZERO32, capsuleHash, capsuleIntact, capsuleJson, forWallet, plainSummary, recoverSigner, typedDataFor, verifyCapsule, type CapsuleFields, type StoredCapsule, type WireTypedData } from "../lib/capsule.ts";

const owner = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const other = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const fields: CapsuleFields = { owner: owner.address, id: "ag_test1", name: "Agent A", task: "Clean and deduplicate the Q3 customer dataset", category: "DATA_PROCESSING", budget: 5000, expiresAt: 1_900_000_000_000, parentHash: null };
const NONCE = "1234567890123456789";

async function sign(f: CapsuleFields = fields, nonce = NONCE, who = owner): Promise<{ td: WireTypedData; sig: string }> {
  const td = typedDataFor(f, nonce);
  const sig = await who.signTypedData({ domain: td.domain, types: td.types, primaryType: "MissionCapsule", message: { ...td.message, owner: td.message.owner as `0x${string}`, parentCapsuleHash: td.message.parentCapsuleHash as `0x${string}`, capsuleHash: td.message.capsuleHash as `0x${string}`, budgetCents: BigInt(td.message.budgetCents), expiresAt: BigInt(td.message.expiresAt), nonce: BigInt(td.message.nonce) } });
  return { td, sig };
}
const stored = (sig: string, f = fields, nonce = NONCE): StoredCapsule => { const json = capsuleJson(f, nonce); return { json, hash: capsuleHash(json), signature: sig, signer: owner.address.toLowerCase(), nonce, signedAt: 1, parentHash: f.parentHash }; };

test("an untouched capsule verifies and recovers the owner", async () => {
  const { td, sig } = await sign();
  assert.equal(await recoverSigner(td, sig), owner.address.toLowerCase());
  assert.deepEqual(await verifyCapsule(fields, stored(sig)), { ok: true, reason: null });
  assert.deepEqual(capsuleIntact(fields, stored(sig)), { ok: true, reason: null });
});

test("known answer: the document and its hash never change by accident", () => {
  const json = capsuleJson(fields, NONCE);
  assert.equal(json, '{"agent":{"id":"ag_test1","name":"Agent A"},"capsuleId":"ag_test1","delegation":{"allowed":true,"parentCapsuleHash":"0x0000000000000000000000000000000000000000000000000000000000000000"},"nonce":"1234567890123456789","owner":"0x70997970c51812dc3a010c7d01b50e0d17dc79c8","schema":"proofpay.mission-capsule/v1","scope":{"allowedCategories":["DATA_PROCESSING"]},"spending":{"maxBudgetCents":"500000"},"task":{"description":"Clean and deduplicate the Q3 customer dataset"},"time":{"expiresAt":1900000000000}}');
  assert.equal(capsuleHash(json), capsuleHash(json));
  assert.match(capsuleHash(json), /^0x[0-9a-f]{64}$/);
  assert.equal(owner.address.toLowerCase(), "0x70997970c51812dc3a010c7d01b50e0d17dc79c8", "test key is the well-known hardhat account #1");
});

// Every field the owner signs, changed by one step: the signature must stop proving the owner approved it.
const edits: [string, (m: WireTypedData["message"]) => void][] = [
  ["budget", (m) => (m.budgetCents = "500001")],
  ["category", (m) => (m.category = "ENTERTAINMENT")],
  ["expiry", (m) => (m.expiresAt = String(Number(m.expiresAt) + 1))],
  ["agent id", (m) => (m.agentId = "ag_other")],
  ["agent name", (m) => (m.name = "Agent B")],
  ["parent capsule hash", (m) => (m.parentCapsuleHash = `0x${"1".repeat(64)}`)],
  ["delegation flag", (m) => (m.delegationAllowed = false)],
  ["nonce", (m) => (m.nonce = "1")],
  ["task hash (the private text)", (m) => (m.capsuleHash = `0x${"2".repeat(64)}`)],
  ["owner", (m) => (m.owner = other.address)],
];
for (const [name, edit] of edits) {
  test(`tamper detected: changing the ${name} breaks the signature`, async () => {
    const { td, sig } = await sign();
    const bad = JSON.parse(JSON.stringify(td)) as WireTypedData;
    edit(bad.message);
    assert.notEqual(await recoverSigner(bad, sig), owner.address.toLowerCase());
  });
}

test("tamper detected: a different domain (name, version, chain) is a different signature", async () => {
  const { td, sig } = await sign();
  for (const patch of [{ name: "NotProofPay" }, { version: "2" }, { chainId: 1 }]) {
    const bad = { ...td, domain: { ...td.domain, ...patch } } as WireTypedData;
    assert.notEqual(await recoverSigner(bad, sig), owner.address.toLowerCase(), JSON.stringify(patch));
  }
  assert.equal(DOMAIN.chainId, CHAIN_ID);
});

test("a signature from a different wallet is rejected, whatever signer is recorded", async () => {
  const { sig } = await sign(fields, NONCE, other);
  // Recorded honestly as the other wallet: the signer is simply not the owner.
  const honest = await verifyCapsule(fields, { ...stored(sig), signer: other.address.toLowerCase() });
  assert.equal(honest.ok, false);
  assert.match(honest.reason ?? "", /signer is not the owner/);
  // Recorded dishonestly as the owner: the signature itself exposes it.
  const forged = await verifyCapsule(fields, stored(sig));
  assert.equal(forged.ok, false);
  assert.match(forged.reason ?? "", /not made by the owner/);
});

test("a signature cannot be replayed on another agent or nonce", async () => {
  const { sig } = await sign();
  assert.equal((await verifyCapsule({ ...fields, id: "ag_copy" }, stored(sig, { ...fields, id: "ag_copy" }))).ok, false, "same signature, different agent");
  assert.equal((await verifyCapsule(fields, stored(sig, fields, "999"))).ok, false, "same signature, different nonce");
});

test("garbage signatures fail cleanly and never throw", async () => {
  for (const bad of ["", "0x", "0x1234", "not-a-signature", "0x" + "00".repeat(65)]) {
    const r = await verifyCapsule(fields, stored(bad));
    assert.equal(r.ok, false, bad);
  }
});

test("quick intact check: edited limits, document or signer are caught without any crypto", async () => {
  const { sig } = await sign();
  const c = stored(sig);
  assert.equal(capsuleIntact(fields, undefined).ok, false);
  assert.equal(capsuleIntact({ ...fields, budget: 9000 }, c).ok, false, "someone raised the budget in the store");
  assert.equal(capsuleIntact({ ...fields, category: "DESIGN" }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, expiresAt: fields.expiresAt + 1 }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, task: "Buy something else" }, c).ok, false, "the private task text is bound too");
  assert.equal(capsuleIntact(fields, { ...c, hash: `0x${"3".repeat(64)}` }).ok, false);
  assert.equal(capsuleIntact(fields, { ...c, signer: other.address }).ok, false);
});

test("helpers bind to their parent", async () => {
  const parent = capsuleHash(capsuleJson(fields, NONCE));
  const child: CapsuleFields = { ...fields, id: "ag_child", name: "Agent B", budget: 1500, parentHash: parent };
  const { td, sig } = await sign(child);
  assert.equal(td.message.parentCapsuleHash, parent);
  assert.equal(await recoverSigner(td, sig), owner.address.toLowerCase());
  assert.equal(typedDataFor(fields, NONCE).message.parentCapsuleHash, ZERO32);
  assert.notEqual(capsuleHash(capsuleJson(child, NONCE)), capsuleHash(capsuleJson({ ...child, parentHash: `0x${"4".repeat(64)}` }, NONCE)), "a different parent is a different capsule");
});

test("wallet and plain-English helpers", () => {
  const td = typedDataFor(fields, NONCE);
  const w = forWallet(td);
  assert.deepEqual(Object.keys(w.types), ["EIP712Domain", "MissionCapsule"]);
  assert.deepEqual(Object.values(td.message).filter((v) => typeof v === "bigint"), [], "no bigints, so it survives JSON");
  assert.equal(JSON.parse(JSON.stringify(td)).message.budgetCents, "500000");
  const s = plainSummary(fields, "Data processing", "5,000 DemoUSD");
  assert.match(s, /Agent A may spend up to 5,000 DemoUSD on Data processing until/);
  assert.match(s, /cannot buy anything else/);
});
