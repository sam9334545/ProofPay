import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import {
  CHAIN_ID,
  DEFAULT_VERIFYING_CONTRACT,
  DOMAIN,
  ZERO32,
  ZERO_ADDR,
  capsuleHash,
  capsuleIntact,
  capsuleJson,
  forWallet,
  isLegacyCapsule,
  plainSummary,
  recoverSigner,
  toViem,
  typedDataFor,
  verifyCapsule,
  type CapsuleFields,
  type StoredCapsule,
  type WireTypedData,
} from "../lib/capsule.ts";

const owner = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const other = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const VENDOR1 = "0x1111111111111111111111111111111111111111";
const VENDOR2 = "0x2222222222222222222222222222222222222222";
const AGENT_WALLET = "0x3333333333333333333333333333333333333333";

const fields: CapsuleFields = {
  owner: owner.address,
  id: "ag_test1",
  name: "Agent A",
  task: "Clean and deduplicate the Q3 customer dataset",
  category: "DATA_PROCESSING",
  budget: 5000,
  expiresAt: 1_900_000_000_000,
  parentHash: null,
  agentWallet: AGENT_WALLET,
  policy: { perTxCap: 2000, reviewAbove: 1500, vendors: [VENDOR1] },
  verifyingContract: DEFAULT_VERIFYING_CONTRACT,
  version: "2",
};
const NONCE = "1234567890123456789";

async function sign(f: CapsuleFields = fields, nonce = NONCE, who = owner): Promise<{ td: WireTypedData; sig: string }> {
  const td = typedDataFor(f, nonce);
  const sig = await who.signTypedData(toViem(td) as Parameters<typeof who.signTypedData>[0]);
  return { td, sig };
}

const stored = (sig: string, f = fields, nonce = NONCE): StoredCapsule => {
  const json = capsuleJson(f, nonce);
  return {
    json,
    hash: capsuleHash(json),
    signature: sig,
    signer: owner.address.toLowerCase(),
    nonce,
    signedAt: 1,
    parentHash: f.parentHash,
    version: f.version ?? "2",
    verifyingContract: f.verifyingContract ?? DEFAULT_VERIFYING_CONTRACT,
    agentWallet: f.agentWallet,
  };
};

test("an untouched v2 capsule verifies and recovers the owner", async () => {
  const { td, sig } = await sign();
  assert.equal(await recoverSigner(td, sig), owner.address.toLowerCase());
  assert.deepEqual(await verifyCapsule(fields, stored(sig)), { ok: true, reason: null });
  assert.deepEqual(capsuleIntact(fields, stored(sig)), { ok: true, reason: null });
  assert.equal(isLegacyCapsule(stored(sig)), false);
});

test("legacy v1 capsules still verify cleanly and are flagged as legacy", async () => {
  const v1Fields: CapsuleFields = {
    owner: owner.address,
    id: "ag_v1",
    name: "Legacy",
    task: "Clean data",
    category: "DATA_PROCESSING",
    budget: 5000,
    expiresAt: 1_900_000_000_000,
    parentHash: null,
    version: "1",
  };
  const { td, sig } = await sign(v1Fields);
  const v1Stored: StoredCapsule = {
    json: capsuleJson(v1Fields, NONCE),
    hash: capsuleHash(capsuleJson(v1Fields, NONCE)),
    signature: sig,
    signer: owner.address.toLowerCase(),
    nonce: NONCE,
    signedAt: 1,
    parentHash: null,
  };
  assert.equal(isLegacyCapsule(v1Stored), true);
  assert.equal(await recoverSigner(td, sig), owner.address.toLowerCase());
  assert.deepEqual(await verifyCapsule(v1Fields, v1Stored), { ok: true, reason: null });
});

test("known answer: v2 document and hash are deterministic", () => {
  const json = capsuleJson(fields, NONCE);
  assert.ok(json.includes('"schema":"proofpay.mission-capsule/v2"'));
  assert.equal(capsuleHash(json), capsuleHash(json));
  assert.match(capsuleHash(json), /^0x[0-9a-f]{64}$/);
  assert.equal(owner.address.toLowerCase(), "0x70997970c51812dc3a010c7d01b50e0d17dc79c8");
});

const edits: [string, (m: Record<string, unknown>) => void][] = [
  ["budget", (m) => (m.budgetCents = "500001")],
  ["perTxCap", (m) => (m.perTxCapCents = "200001")],
  ["reviewAbove", (m) => (m.reviewAboveCents = "150001")],
  ["allowedVendors", (m) => (m.allowedVendors = [VENDOR2])],
  ["agentWallet", (m) => (m.agentWallet = VENDOR2)],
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
  test(`tamper detected: changing the ${name} breaks the v2 signature`, async () => {
    const { td, sig } = await sign();
    const bad = JSON.parse(JSON.stringify(td)) as WireTypedData;
    edit(bad.message as unknown as Record<string, unknown>);
    assert.notEqual(await recoverSigner(bad, sig), owner.address.toLowerCase());
  });
}

test("tamper detected: a different domain (name, version, chainId, verifyingContract) is a different signature", async () => {
  const { td, sig } = await sign();
  for (const patch of [{ name: "NotProofPay" }, { version: "1" }, { chainId: 1 }, { verifyingContract: VENDOR2 }]) {
    const bad = { ...td, domain: { ...td.domain, ...patch } } as WireTypedData;
    assert.notEqual(await recoverSigner(bad, sig), owner.address.toLowerCase(), JSON.stringify(patch));
  }
  assert.equal(DOMAIN.chainId, CHAIN_ID);
});

test("a signature from a different wallet is rejected, whatever signer is recorded", async () => {
  const { sig } = await sign(fields, NONCE, other);
  const honest = await verifyCapsule(fields, { ...stored(sig), signer: other.address.toLowerCase() });
  assert.equal(honest.ok, false);
  assert.match(honest.reason ?? "", /signer is not the owner/);
  const forged = await verifyCapsule(fields, stored(sig));
  assert.equal(forged.ok, false);
  assert.match(forged.reason ?? "", /not made by the owner/);
});

test("a signature cannot be replayed on another agent, nonce, or verifyingContract", async () => {
  const { sig } = await sign();
  assert.equal((await verifyCapsule({ ...fields, id: "ag_copy" }, stored(sig, { ...fields, id: "ag_copy" }))).ok, false);
  assert.equal((await verifyCapsule(fields, stored(sig, fields, "999"))).ok, false);
  assert.equal(
    (await verifyCapsule({ ...fields, verifyingContract: VENDOR2 }, stored(sig, { ...fields, verifyingContract: VENDOR2 }))).ok,
    false
  );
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
  assert.equal(capsuleIntact({ ...fields, budget: 9000 }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, category: "DESIGN" }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, expiresAt: fields.expiresAt + 1 }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, task: "Buy something else" }, c).ok, false);
  assert.equal(capsuleIntact({ ...fields, policy: { perTxCap: 4000 } }, c).ok, false);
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
  assert.notEqual(capsuleHash(capsuleJson(child, NONCE)), capsuleHash(capsuleJson({ ...child, parentHash: `0x${"4".repeat(64)}` }, NONCE)));
});

test("wallet and plain-English helpers", () => {
  const td = typedDataFor(fields, NONCE);
  const w = forWallet(td);
  assert.deepEqual(Object.keys(w.types), ["EIP712Domain", "MissionCapsule"]);
  assert.ok(w.types.EIP712Domain.some((f) => f.name === "verifyingContract"));
  assert.deepEqual(Object.values(td.message).filter((v) => typeof v === "bigint"), []);
  assert.equal(JSON.parse(JSON.stringify(td)).message.budgetCents, "500000");
  assert.equal(ZERO_ADDR.length, 42);
  const s = plainSummary(fields, "Data processing", "5,000 DemoUSD");
  assert.match(s, /Agent A may spend up to 5,000 DemoUSD on Data processing until/);
});
