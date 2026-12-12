import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../lib/agents.ts";
import { decideByRules } from "../lib/agent-brain.ts";
import type { Service } from "../lib/market.ts";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendor = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
const draft = { task: "Clean the Q3 customer file", category: "DATA_PROCESSING" as const, budget: 5000, parentId: null, ttlHours: 48 };

function world() {
  const db: Db = { version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] };
  ops.createAccount(db, owner, { org: "Acme", contact: "A" }, T0);
  ops.createAccount(db, vendor, { org: "Vee", contact: "V", category: "DATA_PROCESSING" }, T0);
  const save = (title: string, price: number) => (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title, description: "Dedupe and tidy a spreadsheet", category: "DATA_PROCESSING", price, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  return { db, save };
}

test("an agent looks at the marketplace, picks a listing itself and proposes it", async () => {
  const { db, save } = world();
  save("Clean customer CSV", 900);
  save("Dedupe customer spreadsheet", 500);
  const agent = await addSigned(db, ownerAcct, draft, T0);
  const ctx = ops.shopContext(db, owner, agent.id, T0 + 1);
  assert.ok(ctx.ok);
  const choice = decideByRules(ctx.data.agent, ctx.data.free, ctx.data.results);
  assert.ok(choice, "it found something to buy");
  assert.equal(choice.considered.length, 2, "and it weighed both listings");
  assert.match(choice.reason, /Best match/);
  const placed = ops.placeAgentOrder(db, owner, agent.id, { ...choice, via: "dashboard" }, T0 + 2);
  assert.ok(placed.ok);
  assert.equal(placed.data.status, "PROPOSED", "the Guardian approved it and it waits for the owner to fund it");
  assert.equal(placed.data.serviceId, choice.serviceId);
  const ev = db.events.find((e) => e.orderId === placed.data.id && e.type === "AGENT_DECIDED");
  assert.ok(ev, "the decision is in the tamper-evident record");
  assert.equal(ev.payload.reason, choice.reason);
});

test("an unsigned agent cannot shop, and an agent with too little budget finds nothing", async () => {
  const { db, save } = world();
  save("Clean customer CSV", 900);
  const made = ops.addAgent(db, owner.address, draft, "manual", T0);
  assert.ok(made.ok);
  assert.equal(ops.shopContext(db, owner, made.data.id, T0).ok, false);
  const poor = await addSigned(db, ownerAcct, { ...draft, budget: 100 }, T0);
  const ctx = ops.shopContext(db, owner, poor.id, T0 + 1);
  assert.ok(ctx.ok);
  assert.equal(decideByRules(ctx.data.agent, ctx.data.free, ctx.data.results), null);
});

test("an outside agent key works for one live agent only, is never stored, and dies with the agent", async () => {
  const { db } = world();
  const agent = await addSigned(db, ownerAcct, draft, T0);
  const minted = ops.mintAgentKey(db, owner, agent.id, T0 + 1);
  assert.ok(minted.ok);
  assert.equal(ops.agentForKey(db, minted.data.key, T0 + 2)?.id, agent.id);
  assert.equal(ops.agentForKey(db, minted.data.key + "x", T0 + 2), null);
  assert.equal(ops.agentForKey(db, "pp_agent_nope", T0 + 2), null);
  assert.equal(ops.mintAgentKey(db, sessionOf(ownerAcct, "vendor"), "nope", T0).ok, false);
  const listed = JSON.stringify(ops.listAgents(db, owner.address));
  assert.ok(!listed.includes(minted.data.key), "the key itself is never stored or listed, only its hash");
  ops.revokeAgent(db, owner.address, agent.id);
  assert.equal(ops.agentForKey(db, minted.data.key, T0 + 3), null, "revoking the agent cuts its key at once");
});

test("a purchase an outside agent proposes outside its limits is blocked by the Guardian", async () => {
  const { db, save } = world();
  const svc = save("Clean customer CSV", 900);
  const agent = await addSigned(db, ownerAcct, { ...draft, budget: 500 }, T0);
  const r = ops.placeAgentOrder(db, owner, agent.id, { serviceId: svc.id, amount: 900, task: svc.title, reason: "x", source: "api", via: "api" }, T0 + 1);
  assert.ok(r.ok);
  assert.equal(r.data.status, "BLOCKED");
});

test("the choice follows the job it is given, not just its standing mission", async () => {
  const { db, save } = world();
  const clean = save("Clean customer CSV", 900);
  ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Translate documents to Hindi", description: "Translation of business documents", category: "DATA_PROCESSING", price: 400, turnaroundHours: 24 }, T0);
  const agent = await addSigned(db, ownerAcct, draft, T0);
  const ctx = ops.shopContext(db, owner, agent.id, T0 + 1, "translate our documents into Hindi");
  assert.ok(ctx.ok);
  const choice = decideByRules(ctx.data.agent, ctx.data.free, ctx.data.results, "translate our documents into Hindi");
  assert.ok(choice);
  assert.match(choice.task, /Hindi/);
  assert.equal(choice.job, "translate our documents into Hindi");
  assert.ok(choice.considered.every((c) => typeof c.hours === "number" && c.track.length > 0));
  void clean;
});
