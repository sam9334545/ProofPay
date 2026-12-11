import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../lib/agents.ts";
import { recoverSigner, toViem, verifyCapsule, type AnyTypedData, type WireTypedData } from "../lib/capsule.ts";
import type { Service } from "../lib/market.ts";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { addSigned, otherAcct, ownerAcct, sessionOf, signAgent } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const other = sessionOf(otherAcct);
const vendor = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
const draft = { task: "Clean the Q3 customer file", category: "DATA_PROCESSING" as const, budget: 5000, parentId: null, ttlHours: 48 };

function world() {
  const db: Db = { version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] };
  ops.createAccount(db, owner, { org: "Acme", contact: "A" }, T0);
  ops.createAccount(db, other, { org: "Other", contact: "O" }, T0);
  ops.createAccount(db, vendor, { org: "Vee", contact: "V", category: "DATA_PROCESSING" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Tidy", description: "", category: "DATA_PROCESSING", price: 500, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  const propose = (agentId: string, amount = 600, at = T0 + 1) => (ops.proposeOrder(db, owner, { agentId, serviceId: svc.id, amount, task: "t", criteria: {} }, at) as { ok: true; data: { status: string; verdict: { reasons: string[]; checks: { id: string; ok: boolean }[] } } }).data;
  return { db, svc, propose };
}
const fresh = (db: Db) => (ops.addAgent(db, owner.address, draft, "manual", T0) as { ok: true; data: Agent }).data;

test("an unsigned agent cannot spend: the Guardian blocks it with a plain reason", () => {
  const { db, propose } = world();
  const a = fresh(db);
  const o = propose(a.id);
  assert.equal(o.status, "BLOCKED");
  assert.ok(o.verdict.checks.find((c) => c.id === "CAPSULE_SIGNED" && !c.ok));
  assert.match(o.verdict.reasons[0], /has not signed .* limits yet/);
});

test("once the owner signs, the same purchase is approved", async () => {
  const { db, propose } = world();
  const a = fresh(db);
  assert.equal(propose(a.id).status, "BLOCKED");
  const signed = await signAgent(db, ownerAcct, a.id, T0 + 1);
  assert.equal(signed.capsule?.signer, owner.address);
  assert.equal(signed.pendingNonce, undefined, "the nonce is used up");
  assert.equal(propose(a.id, 600, T0 + 2).status, "PROPOSED");
});

test("signing rules: only the owner, only once, only active agents, only with a request first", async () => {
  const { db } = world();
  const a = fresh(db);
  assert.equal(ops.signingRequest(db, other, a.id, T0).ok, false, "another owner cannot even ask to sign my agent");
  assert.equal((await ops.submitSignature(db, owner, a.id, "0x" + "11".repeat(65), T0)).ok, false, "no pending request yet");
  const req = ops.signingRequest(db, owner, a.id, T0);
  assert.ok(req.ok);
  assert.equal((await ops.submitSignature(db, owner, a.id, "garbage", T0)).ok, false, "malformed");
  assert.equal((await ops.submitSignature(db, owner, a.id, "0x" + "11".repeat(65), T0)).ok, false, "well-formed but not a valid signature");
  await signAgent(db, ownerAcct, a.id, T0 + 1).catch(() => undefined);
  const again = ops.signingRequest(db, owner, a.id, T0 + 2);
  assert.equal(again.ok, false, "already signed");
  const b = fresh(db);
  ops.revokeAgent(db, owner.address, b.id);
  assert.equal(ops.signingRequest(db, owner, b.id, T0).ok, false, "a revoked agent cannot be signed");
});

test("a signature from another wallet is refused", async () => {
  const { db } = world();
  const a = fresh(db);
  const req = ops.signingRequest(db, owner, a.id, T0);
  assert.ok(req.ok);
  const td = (req as { ok: true; data: { typedData: WireTypedData } }).data.typedData;
  const bad = await otherAcct.signTypedData(toViem(td as unknown as AnyTypedData) as Parameters<typeof otherAcct.signTypedData>[0]);
  const r = await ops.submitSignature(db, owner, a.id, bad, T0);
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.error, /not made by the owner/);
  assert.equal(db.agents.find((x) => x.id === a.id)!.capsule, undefined, "nothing was recorded");
});

test("a signature cannot be moved to another agent", async () => {
  const { db } = world();
  const a = fresh(db), b = fresh(db);
  const signedA = await signAgent(db, ownerAcct, a.id, T0);
  const reqB = ops.signingRequest(db, owner, b.id, T0);
  assert.ok(reqB.ok);
  const r = await ops.submitSignature(db, owner, b.id, signedA.capsule!.signature, T0);
  assert.equal(r.ok, false, "A's signature does not cover B");
});

test("helpers: the parent must be signed first, and the helper's capsule is bound to it", async () => {
  const { db } = world();
  const parent = fresh(db);
  const child = (ops.addAgent(db, owner.address, { ...draft, task: "sub job", budget: 1500, parentId: parent.id }, "manual", T0) as { ok: true; data: Agent }).data;
  const early = ops.signingRequest(db, owner, child.id, T0);
  assert.equal(early.ok, false);
  assert.match(early.ok ? "" : early.error, /parent/i);
  const p = await signAgent(db, ownerAcct, parent.id, T0);
  const c = await signAgent(db, ownerAcct, child.id, T0 + 1);
  assert.equal(c.capsule!.parentHash, p.capsule!.hash);
  assert.notEqual(c.capsule!.hash, p.capsule!.hash);
});

test("editing a signed agent's limits in the stored data is caught on the next purchase", async () => {
  const edits: [string, (a: Agent) => void][] = [
    ["raise the budget", (a) => { a.budget = 90000; }],
    ["change the category", (a) => { a.category = "DESIGN"; }],
    ["extend the expiry", (a) => { a.expiresAt += 10 * 86_400_000; }],
    ["rewrite the private task text", (a) => { a.task = "Buy anything you like"; }],
    ["rename the agent", (a) => { a.name = "Agent Z"; }],
  ];
  for (const [name, edit] of edits) {
    const { db, propose } = world();
    const a = await addSigned(db, ownerAcct, draft, T0);
    assert.equal(propose(a.id).status, "PROPOSED", "fine before the edit");
    edit(db.agents.find((x) => x.id === a.id)!);
    const o = propose(a.id, 600, T0 + 5);
    assert.equal(o.status, "BLOCKED", `should block after: ${name}`);
    assert.ok(o.verdict.checks.some((c) => (c.id === "CAPSULE_UNCHANGED" || c.id === "CAPSULE_SIGNED" || c.id === "CATEGORY_ALLOWED" || c.id === "BUDGET_AVAILABLE" || c.id === "NOT_EXPIRED") && !c.ok), name);
  }
  // The pure limit edits that the other rules would not notice by themselves:
  const { db, propose } = world();
  const a = await addSigned(db, ownerAcct, draft, T0);
  db.agents.find((x) => x.id === a.id)!.task = "Buy anything you like";
  assert.ok(propose(a.id).verdict.checks.find((c) => c.id === "CAPSULE_UNCHANGED" && !c.ok), "a task edit is caught only by the signature check");
  const b = await addSigned(db, ownerAcct, draft, T0);
  delete db.agents.find((x) => x.id === b.id)!.capsule;
  assert.ok(propose(b.id).verdict.checks.find((c) => c.id === "CAPSULE_SIGNED" && !c.ok), "removing the signature blocks it");
});

test("the stored signature passes the full check, and fails if the signature is swapped", async () => {
  const { db } = world();
  const a = await addSigned(db, ownerAcct, draft, T0);
  const stored = db.agents.find((x) => x.id === a.id)!;
  const fields = { owner: owner.address, id: stored.id, name: stored.name, task: stored.task, category: stored.category, budget: stored.budget, expiresAt: stored.expiresAt, parentHash: stored.capsule!.parentHash, agentWallet: stored.agentWallet, verifyingContract: stored.capsule!.verifyingContract };
  assert.deepEqual(await verifyCapsule(fields, stored.capsule!), { ok: true, reason: null });
  const b = await addSigned(db, ownerAcct, draft, T0);
  const swapped = { ...stored.capsule!, signature: db.agents.find((x) => x.id === b.id)!.capsule!.signature };
  assert.equal((await verifyCapsule(fields, swapped)).ok, false, "another agent's signature does not fit this one");
});

test("a shared receipt re-verifies on its own, from public data alone", async () => {
  const { db, svc, propose } = world();
  const agent = await addSigned(db, ownerAcct, draft, T0);
  const order = propose(agent.id, 600) as unknown as { id: string };
  assert.ok(ops.actOnOrder(db, owner, order.id, "fund", {}, T0 + 2).ok);
  void svc;
  const token = (ops.shareOrder(db, owner, order.id, "create", T0 + 11) as { ok: true; data: { token: string } }).data.token;
  const receipt = ops.publicReceipt(db, token)!;
  assert.ok(receipt.capsule);
  assert.equal(await recoverSigner(receipt.capsule.typedData, receipt.capsule.signature), receipt.capsule.signer, "anyone can recover the signer from the public data alone");
  const tampered = JSON.parse(JSON.stringify(receipt.capsule.typedData)) as WireTypedData;
  tampered.message.budgetCents = String(BigInt(tampered.message.budgetCents) + BigInt(1));
  assert.notEqual(await recoverSigner(tampered, receipt.capsule.signature), receipt.capsule.signer, "an edited budget no longer matches the signature");
  assert.ok(!JSON.stringify(receipt).includes(agent.task), "the private task text is not in the receipt");
});

test("asking twice gives the same request, so an earlier copy can still be signed", async () => {
  // The browser can ask twice at once (React runs effects twice in development); neither answer may be left stale.
  const { db } = world();
  const a = fresh(db);
  const first = ops.signingRequest(db, owner, a.id, T0);
  const second = ops.signingRequest(db, owner, a.id, T0 + 5);
  assert.ok(first.ok && second.ok);
  const sign = (td: unknown) => ownerAcct.signTypedData(toViem(td as AnyTypedData) as Parameters<typeof ownerAcct.signTypedData>[0]);
  const r = await ops.submitSignature(db, owner, a.id, await sign(first.data.typedData), T0 + 10, await sign(first.data.registration!.typedData));
  assert.ok(r.ok, r.ok ? "" : r.error);
});
