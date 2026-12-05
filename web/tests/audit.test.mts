import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });

test("running every time-based rule on an empty store invents nothing", () => {
  const db = fresh();
  ops.ensureLedger(db);
  ops.advance(db, T0);
  assert.equal(ops.purgeMock(db, T0), false);
  assert.deepEqual({ a: db.accounts.length, s: db.services.length, o: db.orders.length, g: db.signals.length, e: db.events.length }, { a: 0, s: 0, o: 0, g: 0, e: 0 });
});

test("legacy demo data is removed, open orders on it are refunded, real data and the record survive", async () => {
  const db = fresh();
  const owner = sessionOf(ownerAcct);
  ops.createAccount(db, owner, { org: "Real Owner", contact: "R" }, T0);
  const real = { address: "0xreal00000000000000000000000000000000001", role: "vendor" as const };
  ops.createAccount(db, real, { org: "Real Vendor", contact: "V", category: "DATA_PROCESSING" }, T0);
  const realSvc = (ops.saveService(db, db.accounts.find((a) => a.address === real.address)!, { title: "Real job", description: "", category: "DATA_PROCESSING", price: 100, turnaroundHours: 24 }, T0) as { ok: true; data: { id: string } }).data;
  // What an older build would have left behind.
  const demoAddr = "0xdemo0000000000000000000000000000000c1ea0";
  db.accounts.push({ address: demoAddr, role: "vendor", org: "CleanCo", contact: "x", createdAt: T0, demo: true });
  db.services.push({ id: "sv_demo", vendor: demoAddr, vendorName: "CleanCo", title: "Fake", description: "", category: "DATA_PROCESSING", price: 100, turnaroundHours: 1, active: true, demo: true, createdAt: T0 });
  db.signals.push({ at: T0, type: "demand", category: "DATA_PROCESSING", amount: 1, demo: true });
  const agent = await addSigned(db, ownerAcct, { task: "job", category: "DATA_PROCESSING", budget: 1000, parentId: null, ttlHours: 24 }, T0);
  const stuck = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: "sv_demo", amount: 200, task: "t" }, T0 + 1) as { ok: true; data: { id: string } };
  assert.ok(ops.actOnOrder(db, owner, stuck.data.id, "fund", {}, T0 + 2).ok);
  const keep = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: realSvc.id, amount: 150, task: "t" }, T0 + 3) as { ok: true; data: { id: string } };
  ops.ensureLedger(db);

  assert.equal(ops.purgeMock(db, T0 + 10), true);
  assert.equal(db.services.some((s) => s.demo), false);
  assert.equal(db.accounts.some((a) => a.demo), false);
  assert.equal(db.signals.some((g) => g.demo), false);
  assert.equal(db.signals.length, 2, "only the two real requests remain");
  assert.equal(db.services.length, 1, "the real listing stays");
  assert.equal(db.accounts.length, 2, "real accounts stay");
  const o = db.orders.find((x) => x.id === stuck.data.id)!;
  assert.equal(o.status, "CANCELLED");
  assert.equal(db.agents.find((a) => a.id === agent.id)!.spent, 0, "the locked money came back");
  assert.equal(db.orders.find((x) => x.id === keep.data.id)!.status, "PROPOSED", "unrelated orders are untouched");
  assert.equal(ops.verifyAll(db).ok, true, "the hash-chained record still verifies");
  assert.equal(ops.purgeMock(db, T0 + 20), false, "second run changes nothing");
});

/* ---- PostgreSQL store (embedded Postgres in a temp folder; the same SQL runs on a real server via DATABASE_URL) ---- */

process.env.DATABASE_URL = "";
process.env.MARKET_DATA_DIR = mkdtempSync(join(tmpdir(), "pp-pg-"));
const store = await import("../lib/market-store.ts");
const acct = (org: string, role: "owner" | "vendor" = "owner") => ({ address: `0x${org}`, role, org, contact: "c", createdAt: 1 });

test("the database starts empty, answers health checks, and survives a cache drop", async () => {
  assert.deepEqual(await store.storeHealth(), { ok: true, engine: "embedded" });
  const empty = await store.withDb((db) => db.accounts.length + db.orders.length + db.services.length);
  assert.equal(empty, 0);
  await store.withDb((db, touch) => { db.accounts.push(acct("a")); db.accounts.push(acct("b", "vendor")); db.ledger = { seq: 3, hash: "ab".repeat(32) }; touch(); });
  store.dropCache();
  const back = await store.withDb((db) => ({ n: db.accounts.map((a) => a.org), ledger: db.ledger }));
  assert.deepEqual(back, { n: ["a", "b"], ledger: { seq: 3, hash: "ab".repeat(32) } }, "read back from the database itself, in order");
});

test("only what changed is written, and edits, removals and reordering all persist", async () => {
  await store.withDb((db, touch) => { db.ledger = null; db.accounts[0].org = "renamed"; db.accounts.splice(1, 1); db.accounts.push(acct("c")); touch(); });
  store.dropCache();
  const names = await store.withDb((db) => db.accounts.map((a) => a.org));
  assert.deepEqual(names, ["renamed", "c"]);
});

test("a failed unit of work saves nothing and leaves no half-done state in memory", async () => {
  await assert.rejects(store.withDb((db, touch) => { db.accounts.push(acct("ghost")); touch(); throw new Error("boom"); }), /boom/);
  assert.deepEqual(await store.withDb((db) => db.accounts.map((a) => a.org)), ["renamed", "c"], "memory is back to what the database holds");
  store.dropCache();
  assert.deepEqual(await store.withDb((db) => db.accounts.map((a) => a.org)), ["renamed", "c"], "and so is the database");
  // A write the database refuses (duplicate key) rolls back everything in that unit of work.
  await assert.rejects(store.withDb((db, touch) => { db.accounts.push(acct("d")); db.accounts.push(acct("d")); touch(); }), /duplicate/);
  store.dropCache();
  assert.deepEqual(await store.withDb((db) => db.accounts.map((a) => a.org)), ["renamed", "c"]);
});

test("many requests at once are serialised: none is lost", async () => {
  const before = await store.withDb((db) => db.accounts.length);
  await Promise.all(Array.from({ length: 25 }, (_, i) => store.withDb((db, touch) => { db.accounts.push(acct(`p${i}`)); touch(); })));
  store.dropCache();
  assert.equal(await store.withDb((db) => db.accounts.length), before + 25);
});

test("a whole marketplace round trip through the database keeps the hash-chained record valid", async () => {
  const owner = sessionOf(ownerAcct);
  const vendorSession = { address: "0xvendorpg000000000000000000000000000001", role: "vendor" as const };
  await store.withDb(async (db, touch) => {
    ops.createAccount(db, owner, { org: "PG Owner", contact: "o" }, T0);
    ops.createAccount(db, vendorSession, { org: "PG Vendor", contact: "v", category: "DATA_PROCESSING" }, T0);
    const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendorSession.address)!, { title: "Tidy", description: "", category: "DATA_PROCESSING", price: 100, turnaroundHours: 24 }, T0) as { ok: true; data: { id: string } }).data;
    const agent = await addSigned(db, ownerAcct, { task: "tidy", category: "DATA_PROCESSING", budget: 1000, parentId: null, ttlHours: 24 }, T0);
    const o = (ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 200, task: "t", criteria: { format: "csv", minChars: 3 } }, T0 + 1) as { ok: true; data: { id: string } }).data;
    ops.actOnOrder(db, owner, o.id, "fund", {}, T0 + 2);
    ops.actOnOrder(db, vendorSession, o.id, "accept", {}, T0 + 3);
    ops.actOnOrder(db, vendorSession, o.id, "submit", { name: "o.csv", text: "a,b\n1,2\n" }, T0 + 4);
    ops.actOnOrder(db, owner, o.id, "release", {}, T0 + 5);
    ops.ensureLedger(db);
    touch();
  });
  store.dropCache();
  const check = await store.withDb((db) => ({ verify: ops.verifyAll(db), orders: db.orders.filter((o) => o.ownerOrg === "PG Owner").map((o) => o.status), events: db.events.length }));
  assert.equal(check.verify.ok, true, JSON.stringify(check.verify));
  assert.deepEqual(check.orders, ["RELEASED"]);
  assert.ok(check.events >= 5);
});
