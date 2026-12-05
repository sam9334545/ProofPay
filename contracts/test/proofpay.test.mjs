import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { deploy, makeChain, send } from "./harness.mjs";
// The real signer from the web app: if this passes, a capsule signed in the browser works on-chain unchanged.
import { capsuleHash, capsuleJson, toViem, typedDataFor } from "../../web/lib/capsule.ts";

const ownerKey = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const otherKey = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const OWNER = ownerKey.address;
const VENDOR = "0x00000000000000000000000000000000000000a1";
const STRANGER = "0x00000000000000000000000000000000000000b2";
const DEPLOYER = "0x00000000000000000000000000000000000000d0";
const cat = (c) => keccak256(stringToHex(c));
const DAY = 86_400;
const T0 = 1_800_000_000;

async function world() {
  const chain = await makeChain(T0);
  const usd = await deploy(chain, DEPLOYER, "DemoUSD");
  const reg = await deploy(chain, DEPLOYER, "MissionRegistry");
  const esc = await deploy(chain, DEPLOYER, "ProofPayEscrow", [usd.address, reg.address]);
  assert.ok((await send(chain, DEPLOYER, reg, "setEscrow", [esc.address])).ok);
  assert.ok((await send(chain, OWNER, usd, "faucet")).ok);
  assert.ok((await send(chain, OWNER, usd, "approve", [esc.address, 2n ** 255n])).ok);
  return { chain, usd, reg, esc, nonce: 100n };
}

/** Builds and signs a capsule exactly the way the web app does, then returns what createMission takes. */
async function capsule(w, over = {}, signer = ownerKey) {
  w.nonce += 1n;
  const f = { owner: OWNER, id: `ag_${w.nonce}`, name: "Agent", task: `job ${w.nonce}`, category: "DATA_PROCESSING", budget: 5000, expiresAt: (T0 + 7 * DAY) * 1000, parentHash: null, ...over };
  const td = typedDataFor(f, w.nonce.toString());
  const signature = await signer.signTypedData(toViem(td));
  const m = td.message;
  const tuple = { owner: m.owner, agentId: m.agentId, name: m.name, category: m.category, budgetCents: BigInt(m.budgetCents), expiresAt: BigInt(m.expiresAt), parentCapsuleHash: m.parentCapsuleHash, delegationAllowed: m.delegationAllowed, nonce: BigInt(m.nonce), capsuleHash: m.capsuleHash };
  return { tuple, signature, id: m.capsuleHash, f };
}
const create = (w, c, from = STRANGER) => send(w.chain, from, w.reg, "createMission", [c.tuple, c.signature]);
const fund = (w, mission, cents, category = "DATA_PROCESSING", vendor = VENDOR) => send(w.chain, OWNER, w.esc, "createEscrow", [mission, vendor, BigInt(cents), cat(category), cat("task"), BigInt(w.chain.time + 2 * DAY)]);
const bal = async (w, who) => (await send(w.chain, who, w.usd, "balanceOf", [who])).value;

test("DemoUSD faucet gives once a day", async () => {
  const w = await world();
  assert.equal(await bal(w, OWNER), 10_000_000_000n);
  const again = await send(w.chain, OWNER, w.usd, "faucet");
  assert.equal(again.error, "FaucetCooldown");
  w.chain.time += DAY + 1;
  assert.ok((await send(w.chain, OWNER, w.usd, "faucet")).ok);
});

test("a capsule signed by the web app's own code is accepted on-chain, by anyone who relays it", async () => {
  const w = await world();
  const c = await capsule(w);
  // Sanity: the hash we put on-chain is the hash of the private document.
  assert.equal(c.id, capsuleHash(capsuleJson(c.f, (w.nonce).toString())));
  assert.ok((await create(w, c)).ok);
  const m = (await send(w.chain, OWNER, w.reg, "missions", [c.id])).value;
  assert.equal(m[0].toLowerCase(), OWNER.toLowerCase());
  assert.equal(m[3], 500000n);
});

test("forged, edited, replayed and already-registered capsules are refused", async () => {
  const w = await world();
  const stranger = await capsule(w, {}, otherKey);
  assert.equal((await create(w, stranger)).error, "BadSignature", "signed by someone who is not the owner");
  const ok = await capsule(w);
  const edited = { ...ok, tuple: { ...ok.tuple, budgetCents: ok.tuple.budgetCents * 10n } };
  assert.equal((await create(w, edited)).error, "BadSignature", "budget raised after signing");
  const flipped = { ...ok, tuple: { ...ok.tuple, category: "DESIGN" } };
  assert.equal((await create(w, flipped)).error, "BadSignature", "category changed after signing");
  assert.ok((await create(w, ok)).ok);
  assert.equal((await create(w, ok)).error, "NonceUsed");
  const expired = await capsule(w, { expiresAt: (T0 - 10) * 1000 });
  assert.equal((await create(w, expired)).error, "BadExpiry");
  const bad = { ...ok, signature: "0x1234" };
  assert.equal((await create(w, bad)).error, "BadSignature");
});

test("helpers can only be smaller, shorter, same category, and no deeper than 3 levels", async () => {
  const w = await world();
  const root = await capsule(w);
  assert.ok((await create(w, root)).ok);
  const big = await capsule(w, { budget: 6000, parentHash: root.id });
  assert.equal((await create(w, big)).error, "OverParentBudget");
  const longer = await capsule(w, { budget: 100, parentHash: root.id, expiresAt: (T0 + 30 * DAY) * 1000 });
  assert.equal((await create(w, longer)).error, "ParentExpiresFirst");
  const wrongCat = await capsule(w, { budget: 100, parentHash: root.id, category: "DESIGN" });
  assert.equal((await create(w, wrongCat)).error, "CategoryMismatch");
  const orphan = await capsule(w, { budget: 100, parentHash: keccak256(stringToHex("nobody")) });
  assert.equal((await create(w, orphan)).error, "UnknownParent");
  let parent = root.id;
  for (let i = 0; i < 3; i++) {
    const h = await capsule(w, { budget: 1000 - i * 100, parentHash: parent });
    assert.ok((await create(w, h)).ok, `level ${i + 1}`);
    parent = h.id;
  }
  const tooDeep = await capsule(w, { budget: 10, parentHash: parent });
  assert.equal((await create(w, tooDeep)).error, "TooDeep");
});

test("the money shot: an over-budget purchase reverts and no money moves", async () => {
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
  const left = await fund(w, helper.id, 10_001);
  assert.equal(left.error, "OverBudget", "the helper has 100.00 left, not 100.01");
});

test("revoking a parent stops every helper below it, with one write", async () => {
  const w = await world();
  const root = await capsule(w, { budget: 5000 });
  const mid = await capsule(w, { budget: 2000, parentHash: root.id });
  const leaf = await capsule(w, { budget: 500, parentHash: mid.id });
  for (const c of [root, mid, leaf]) assert.ok((await create(w, c)).ok);
  assert.ok((await fund(w, leaf.id, 10_000)).ok);
  assert.equal((await send(w.chain, STRANGER, w.reg, "revoke", [mid.id])).error, "NotOwner");
  assert.ok((await send(w.chain, OWNER, w.reg, "revoke", [mid.id])).ok);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [leaf.id])).value, false);
  assert.equal((await send(w.chain, OWNER, w.reg, "isActive", [root.id])).value, true);
  const r = await fund(w, leaf.id, 10_000);
  assert.equal(r.error, "MissionRevoked_");
  assert.ok((await fund(w, root.id, 10_000)).ok, "the parent is untouched");
  // The revoked helper's allocation went back to the root (the leaf's own spend is on the leaf).
  assert.equal((await send(w.chain, OWNER, w.reg, "available", [root.id])).value, 500_000n - 10_000n);
  assert.equal((await send(w.chain, OWNER, w.reg, "revoke", [mid.id])).error, "AlreadyRevoked");
});

test("expiry stops spending, for helpers when the parent ends first", async () => {
  const w = await world();
  const root = await capsule(w, { expiresAt: (T0 + DAY) * 1000 });
  assert.ok((await create(w, root)).ok);
  w.chain.time = T0 + DAY + 1;
  const r = await send(w.chain, OWNER, w.esc, "createEscrow", [root.id, VENDOR, 100n, cat("DATA_PROCESSING"), cat("t"), BigInt(T0 + 3 * DAY)]);
  assert.equal(r.error, "MissionExpired");
});

test("escrow: deliver, reject once, redeliver, release pays the vendor", async () => {
  const w = await world();
  const root = await capsule(w);
  await create(w, root);
  assert.ok((await fund(w, root.id, 140_000)).ok);
  assert.equal((await send(w.chain, STRANGER, w.esc, "submit", [1n, cat("file")])).error, "NotVendor");
  assert.equal((await send(w.chain, OWNER, w.esc, "release", [1n])).error, "WrongState");
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("file")])).ok);
  assert.equal((await send(w.chain, STRANGER, w.esc, "release", [1n])).error, "NotOrderOwner");
  assert.ok((await send(w.chain, OWNER, w.esc, "reject", [1n, cat("why")])).ok);
  assert.ok((await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("file2")])).ok);
  assert.ok((await send(w.chain, OWNER, w.esc, "release", [1n])).ok);
  assert.equal(await bal(w, VENDOR), 1_400_000_000n);
  assert.equal((await send(w.chain, OWNER, w.esc, "release", [1n])).error, "WrongState", "cannot pay twice");
});

test("escrow: second rejection, expiry and silent owner all resolve safely", async () => {
  const w = await world();
  const root = await capsule(w);
  await create(w, root);
  const start = await bal(w, OWNER);
  // Two rejections refund.
  await fund(w, root.id, 100_000);
  await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("a")]);
  await send(w.chain, OWNER, w.esc, "reject", [1n, cat("r")]);
  await send(w.chain, VENDOR, w.esc, "submit", [1n, cat("b")]);
  await send(w.chain, OWNER, w.esc, "reject", [1n, cat("r")]);
  assert.equal(await bal(w, OWNER), start);
  assert.equal((await send(w.chain, OWNER, w.reg, "available", [root.id])).value, 500_000n, "the budget came back too");
  // Nobody delivers: refundable only after the deadline.
  await fund(w, root.id, 100_000);
  assert.equal((await send(w.chain, STRANGER, w.esc, "refundExpired", [2n])).error, "TooEarly");
  w.chain.time = T0 + 2 * DAY + 5;
  assert.ok((await send(w.chain, STRANGER, w.esc, "refundExpired", [2n])).ok);
  assert.equal(await bal(w, OWNER), start);
  // Delivered but the owner stays silent: the vendor can claim after the review window.
  w.chain.time = T0 + 3 * DAY;
  const o = await fund(w, root.id, 100_000);
  assert.ok(o.ok);
  await send(w.chain, VENDOR, w.esc, "submit", [3n, cat("c")]);
  assert.equal((await send(w.chain, VENDOR, w.esc, "claimAfterReview", [3n])).error, "TooEarly");
  w.chain.time += 3 * DAY + 1;
  assert.ok((await send(w.chain, VENDOR, w.esc, "claimAfterReview", [3n])).ok);
  assert.equal(await bal(w, VENDOR), 1_000_000_000n);
});

test("only the mission's owner can fund it, and not to themselves", async () => {
  const w = await world();
  const root = await capsule(w);
  await create(w, root);
  const thief = await send(w.chain, STRANGER, w.esc, "createEscrow", [root.id, VENDOR, 100n, cat("DATA_PROCESSING"), cat("t"), BigInt(T0 + DAY)]);
  assert.equal(thief.error, "NotMissionOwner");
  const self = await send(w.chain, OWNER, w.esc, "createEscrow", [root.id, OWNER, 100n, cat("DATA_PROCESSING"), cat("t"), BigInt(T0 + DAY)]);
  assert.equal(self.error, "BadVendor");
  const direct = await send(w.chain, STRANGER, w.reg, "authorizeSpend", [root.id, 100n, cat("DATA_PROCESSING")]);
  assert.equal(direct.error, "OnlyEscrow", "nobody can reserve spend except the escrow");
});

test("anchor log only grows", async () => {
  const chain = await makeChain(T0);
  const log = await deploy(chain, DEPLOYER, "AnchorLog");
  const key = cat("or_1");
  assert.ok((await send(chain, STRANGER, log, "anchor", [key, cat("h1"), 3])).ok);
  assert.equal((await send(chain, STRANGER, log, "anchor", [key, cat("h0"), 2])).error, "CountMustGrow");
  assert.ok((await send(chain, STRANGER, log, "anchor", [key, cat("h2"), 5])).ok);
});
