import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_DEPTH, attenuate, cleanPolicy, createAgent, type Agent } from "../lib/agents.ts";
import * as ops from "../lib/market-ops.ts";
import { capsuleJson, plainSummary } from "../lib/capsule.ts";
import { scopeDrift } from "../lib/market.ts";
import type { Order } from "../lib/market.ts";
import type { Db } from "../lib/market-store.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const V1 = "0x1111111111111111111111111111111111111111";
const V2 = "0x2222222222222222222222222222222222222222";
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });
const draft = (o = {}) => ({ task: "clean data", category: "DATA_PROCESSING" as const, budget: 5000, parentId: null, ttlHours: 24, ...o });

test("policy input is cleaned into a stable shape", () => {
  assert.equal(cleanPolicy(undefined), undefined);
  assert.equal(cleanPolicy({ perTxCap: -5, reviewAbove: "x", vendors: ["nope"] }), undefined);
  assert.deepEqual(cleanPolicy({ perTxCap: "100", vendors: [V2.toUpperCase().replace("0X", "0x"), V1, V1] }), { perTxCap: 100, vendors: [V1, V2] });
});

test("helpers can only tighten the parent's rules", () => {
  const parent = { perTxCap: 500, reviewAbove: 300, vendors: [V1, V2] };
  assert.deepEqual(attenuate(parent, { perTxCap: 900 }), { perTxCap: 500, reviewAbove: 300, vendors: [V1, V2] });
  assert.deepEqual(attenuate(parent, { perTxCap: 100, vendors: [V1] }), { perTxCap: 100, reviewAbove: 300, vendors: [V1] });
  assert.deepEqual(attenuate(parent, { vendors: ["0x3333333333333333333333333333333333333333"] })?.vendors, [V1, V2]);
  assert.deepEqual(attenuate(undefined, { perTxCap: 5 }), { perTxCap: 5 });
});

test("a cap above the budget or approval above the cap is refused", () => {
  assert.ok("error" in createAgent([], draft({ policy: { perTxCap: 6000 } }), "manual", T0));
  assert.ok("error" in createAgent([], draft({ policy: { perTxCap: 100, reviewAbove: 200 } }), "manual", T0));
});

test("helpers stop at the maximum depth", () => {
  let agents: Agent[] = [];
  let parentId: string | null = null;
  for (let i = 0; i <= MAX_DEPTH; i++) {
    const r = createAgent(agents, draft({ budget: 5000 - i * 100, parentId }), "manual", T0 + i);
    assert.ok(!("error" in r), "error" in r ? r.error : "");
    if ("error" in r) return;
    agents = r.agents;
    parentId = r.agent.id;
  }
  const tooDeep = createAgent(agents, draft({ budget: 100, parentId }), "manual", T0 + 99);
  assert.ok("error" in tooDeep);
});

test("the policy is part of what the owner signs", () => {
  const f = { owner: "0xabc0000000000000000000000000000000000001", id: "ag_1", name: "A", task: "t", category: "RESEARCH", budget: 10, expiresAt: T0, parentHash: null };
  assert.notEqual(capsuleJson(f, "1"), capsuleJson({ ...f, policy: { perTxCap: 5 } }, "1"));
  assert.equal(capsuleJson(f, "1"), capsuleJson({ ...f, policy: {} }, "1"), "an empty policy must not change old capsules");
  assert.match(plainSummary({ ...f, policy: { perTxCap: 5, vendors: [V1] } }, "Research", "10 DemoUSD"), /no single purchase above 5.*1 approved vendor/);
});

test("scope drift warns on unrelated purchases and stays quiet on related ones", () => {
  assert.equal(scopeDrift({ name: "A", task: "Clean the customer spreadsheet" }, { title: "Spreadsheet cleaning", description: "" }), null);
  assert.match(scopeDrift({ name: "A", task: "Clean the customer spreadsheet" }, { title: "Logo design", description: "brand marks" }) ?? "", /does not look related/);
  assert.equal(scopeDrift({ name: "A", task: "" }, { title: "Anything", description: "" }), null);
});

async function setup(policy: object) {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme", contact: "Ann" }, T0);
  const vendorAcct = { address: V1, role: "vendor" as const };
  ops.createAccount(db, vendorAcct, { org: "Vee", contact: "V", category: "DATA_PROCESSING" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === V1)!, { title: "Spreadsheet cleaning", description: "x", category: "DATA_PROCESSING", price: 100, turnaroundHours: 24 }, T0) as { ok: true; data: { id: string } }).data;
  const agent = await addSigned(db, ownerAcct, draft({ policy }), T0);
  return { db, agent, svc };
}
const propose = (db: Db, agentId: string, serviceId: string, amount: number) => {
  const r = ops.proposeOrder(db, owner, { agentId, serviceId, amount, task: "clean" }, T0 + 10);
  assert.ok(r.ok);
  return (r as { ok: true; data: Order }).data;
};

test("per-purchase cap and vendor list block; approval threshold asks for review", async () => {
  const cap = await setup({ perTxCap: 400 });
  const o1 = propose(cap.db, cap.agent.id, cap.svc.id, 500);
  assert.equal(o1.status, "BLOCKED");
  assert.match(o1.verdict.reasons.join(" "), /limit for one purchase/);

  const list = await setup({ vendors: [V2] });
  const o2 = propose(list.db, list.agent.id, list.svc.id, 200);
  assert.equal(o2.status, "BLOCKED");
  assert.match(o2.verdict.reasons.join(" "), /approved vendor list/);

  const rev = await setup({ reviewAbove: 300, vendors: [V1] });
  const small = propose(rev.db, rev.agent.id, rev.svc.id, 250);
  assert.equal(small.verdict.decision, "APPROVE");
  const big = propose(rev.db, rev.agent.id, rev.svc.id, 900);
  assert.equal(big.verdict.decision, "REVIEW");
  assert.equal(big.status, "PROPOSED");
  const noConfirm = ops.actOnOrder(rev.db, owner, big.id, "fund", {}, T0 + 20);
  assert.equal(noConfirm.ok, false, "REVIEW must not fund without an explicit yes");
  const yes = ops.actOnOrder(rev.db, owner, big.id, "fund", { confirm: true }, T0 + 30);
  assert.ok(yes.ok);
  const funded = rev.db.events.find((e) => e.orderId === big.id && e.type === "ESCROW_FUNDED");
  assert.equal(funded?.payload.approvedByOwner, true);
  assert.equal(ops.verifyAll(rev.db).ok, true);
});
