import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

/**
 * Builds a real record, saves it in the database, then edits the saved data the way someone with database access might
 * (each edit on its own fresh database), reloads from the database, and proves each edit is detected.
 */
process.env.DATABASE_URL = "";
const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendor = { address: "0xvendortamper00000000000000000000000001", role: "vendor" as const };
type Store = typeof import("../lib/market-store.ts");
let n = 0;
async function freshStore(): Promise<Store> {
  process.env.MARKET_DATA_DIR = mkdtempSync(join(tmpdir(), "pp-tamper-"));
  return (await import(`../lib/market-store.ts?tamper${n++}`)) as Store;
}

/** Two real orders, one paid and one refunded, saved in the given database. */
async function withRecord(store: Store) {
  await store.withDb(async (db, touch) => {
    ops.createAccount(db, owner, { org: "Tamper Owner", contact: "o" }, T0);
    ops.createAccount(db, vendor, { org: "Tamper Vendor", contact: "v", category: "DATA_PROCESSING" }, T0);
    const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Tidy", description: "", category: "DATA_PROCESSING", price: 100, turnaroundHours: 24 }, T0) as { ok: true; data: { id: string } }).data;
    const agent = await addSigned(db, ownerAcct, { task: "tidy", category: "DATA_PROCESSING", budget: 5000, parentId: null, ttlHours: 24 }, T0);
    const make = (amount: number, at: number) => (ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount, task: "t", criteria: { format: "csv", minChars: 3 } }, at) as { ok: true; data: { id: string } }).data.id;
    const a = make(300, T0 + 10);
    ops.actOnOrder(db, owner, a, "fund", {}, T0 + 11);
    ops.actOnOrder(db, vendor, a, "accept", {}, T0 + 12);
    ops.actOnOrder(db, vendor, a, "submit", { name: "o.csv", text: "a,b\n1,2\n" }, T0 + 13);
    ops.actOnOrder(db, owner, a, "release", {}, T0 + 14);
    const b = make(400, T0 + 20);
    ops.actOnOrder(db, owner, b, "fund", {}, T0 + 21);
    ops.actOnOrder(db, vendor, b, "decline", { reason: "busy" }, T0 + 22);
    ops.ensureLedger(db);
    touch();
  });
  store.dropCache();
}

test("a record saved in the database and read back verifies", async () => {
  const store = await freshStore();
  await withRecord(store);
  const r = await store.withDb((db) => ({ v: ops.verifyAll(db), events: db.events.length }));
  assert.equal(r.v.ok, true, JSON.stringify(r.v));
  assert.ok(r.events >= 8);
});

const edits: [string, (db: Db) => void][] = [
  ["change an amount in an event", (db) => { const e = db.events.find((x) => typeof x.payload.amount === "number")!; e.payload = { ...e.payload, amount: 1 }; }],
  ["delete the newest event overall", (db) => { db.events.pop(); }],
  ["delete an event from the middle", (db) => { db.events.splice(Math.floor(db.events.length / 2), 1); }],
  ["delete every event of one order", (db) => { const id = db.orders.find((o) => o.eventCount)!.id; db.events = db.events.filter((e) => e.orderId !== id); }],
  ["rewrite an order's recorded head", (db) => { db.orders.find((o) => o.headHash)!.headHash = "0".repeat(64); }],
  ["change who performed an action", (db) => { const e = db.events[3]; e.actor = e.actor === "owner" ? "vendor" : "owner"; }],
  ["swap two events", (db) => { [db.events[2], db.events[3]] = [db.events[3], db.events[2]]; }],
];

for (const [name, edit] of edits) {
  test(`database tampering is caught after reloading: ${name}`, async () => {
    const store = await freshStore();
    await withRecord(store);
    await store.withDb((db, touch) => { edit(db); touch(); });
    store.dropCache();
    assert.equal(await store.withDb((db) => ops.verifyAll(db).ok), false);
  });
}
