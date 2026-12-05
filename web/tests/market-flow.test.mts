import assert from "node:assert/strict";
import { test } from "node:test";
import { HOUR } from "../lib/market.ts";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { verifyEventsSync } from "../lib/hashchain-sync.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendor = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });
const mustOk = <T,>(r: ops.Res<T>): T => { assert.ok(r.ok, r.ok ? "" : r.error); return (r as { ok: true; data: T }).data; };

/** A complete paid order plus a second one, in a fresh in-memory database. */
async function scenario() {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme", contact: "Ann" }, T0);
  ops.createAccount(db, vendor, { org: "Vee Co", contact: "Vic", category: "DATA_PROCESSING" }, T0);
  const agent = await addSigned(db, ownerAcct, { task: "clean data", category: "DATA_PROCESSING", budget: 9000, parentId: null, ttlHours: 48 }, T0);
  const svc = mustOk(ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Tidy CSVs", description: "x", category: "DATA_PROCESSING", price: 500, turnaroundHours: 24 }, T0));
  const make = (amount: number, at: number) => {
    const o = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount, task: "Clean the Q3 file", criteria: { format: "csv", minChars: 5 } }, at));
    mustOk(ops.actOnOrder(db, owner, o.id, "fund", {}, at + 1000));
    mustOk(ops.actOnOrder(db, vendor, o.id, "accept", {}, at + 2000));
    mustOk(ops.actOnOrder(db, vendor, o.id, "submit", { name: "out.csv", text: "id,name\n1,Al\n2,Bo\n" }, at + 3000));
    mustOk(ops.actOnOrder(db, owner, o.id, "release", {}, at + 4000));
    return o;
  };
  const a = make(600, T0 + 10_000);
  const b = make(700, T0 + 20_000);
  ops.ensureLedger(db);
  return { db, a, b, agent, svc };
}

test("a normal flow produces a record that verifies end to end", async () => {
  const { db, a } = await scenario();
  const all = ops.verifyAll(db);
  assert.equal(all.ok, true, JSON.stringify(all));
  assert.ok(db.events.length >= 10);
  assert.ok(db.events.every((e) => e.ghash));
  const mine = db.events.filter((e) => e.orderId === a.id);
  assert.equal(a.eventCount, mine.length);
  assert.equal(a.headHash, mine.at(-1)!.hash);
  assert.deepEqual(mine.map((e) => e.type), ["GUARDIAN_DECISION", "ESCROW_FUNDED", "VENDOR_ACCEPTED", "DELIVERED", "PAYMENT_RELEASED"]);
});

test("verifyAll catches every kind of edit made directly to the stored data", async () => {
  const edits: [string, (db: Db, ids: { a: string; b: string }) => void][] = [
    ["edit an amount inside an event", (db) => { db.events[1].payload = { ...db.events[1].payload, amount: 1 }; }],
    ["edit an event's actor", (db) => { db.events[2].actor = "owner"; }],
    ["delete a middle event", (db) => { db.events.splice(3, 1); }],
    ["delete the newest event of the first order", (db, { a }) => { const i = db.events.map((e) => e.orderId).lastIndexOf(a); db.events.splice(i, 1); }],
    ["delete the very last event", (db) => { db.events.pop(); }],
    ["swap two events", (db) => { [db.events[2], db.events[3]] = [db.events[3], db.events[2]]; }],
    ["move an event between orders", (db, { a, b }) => { const e = db.events.find((x) => x.orderId === a)!; e.orderId = b; }],
    ["tamper the recorded order head", (db, { a }) => { db.orders.find((o) => o.id === a)!.headHash = "0".repeat(64); }],
    ["tamper the recorded event count", (db, { a }) => { db.orders.find((o) => o.id === a)!.eventCount = 99; }],
    ["tamper the ledger head", (db) => { db.ledger = { seq: db.ledger!.seq, hash: "f".repeat(64) }; }],
  ];
  for (const [name, edit] of edits) {
    const { db, a, b } = await scenario();
    edit(db, { a: a.id, b: b.id });
    assert.equal(ops.verifyAll(db).ok, false, `should have caught: ${name}`);
  }
});

test("an edit with perfectly recomputed hashes on one order is still caught by the recorded head and the ledger", async () => {
  const { db, a } = await scenario();
  // A careful attacker rewrites one event AND recomputes every later hash of that order's chain.
  const mine = db.events.filter((e) => e.orderId === a.id);
  mine[1].payload = { ...mine[1].payload, amount: 1 };
  let prev = "GENESIS";
  for (const e of mine) {
    e.prevHash = prev;
    e.hash = rehash(e, prev);
    prev = e.hash;
  }
  assert.equal(verifyEventsSync(mine).ok, true, "on its own the rewritten chain looks perfectly valid, that is the attack");
  const order = db.orders.find((o) => o.id === a.id)!;
  const byHead = verifyEventsSync(mine, { headHash: order.headHash, count: order.eventCount });
  assert.equal(byHead.ok, false, "the head recorded at write time no longer matches");
  const all = ops.verifyAll(db);
  assert.equal(all.ok, false);
  assert.equal(all.ledger.ok, false, "and the global ledger, which links every event hash, breaks too");
});

import { eventBody } from "../lib/hashchain.ts";
import { sha256 } from "../lib/hashchain-sync.ts";
function rehash(e: { seq: number; orderId: string; type: string; actor: string; at: number; payload: Record<string, string | number | boolean | null> }, prev: string) {
  return sha256(prev + eventBody(e));
}

test("old data without a ledger is adopted once and then verifies", async () => {
  const { db } = await scenario();
  for (const e of db.events) { delete e.gseq; delete e.gprev; delete e.ghash; }
  db.ledger = null;
  for (const o of db.orders) { delete o.headHash; delete o.eventCount; }
  assert.equal(ops.ensureLedger(db), true);
  assert.equal(ops.verifyAll(db).ok, true);
  assert.equal(ops.ensureLedger(db), false, "second run changes nothing");
});

test("events carry no free text or names, so a shared receipt cannot leak them", async () => {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Secret Org Name", contact: "Ann Private" }, T0);
  ops.createAccount(db, vendor, { org: "Vee Private Co", contact: "Vic" }, T0);
  const agent = await addSigned(db, ownerAcct, { task: "confidential job", category: "DATA_PROCESSING", budget: 5000, parentId: null, ttlHours: 24 }, T0);
  const svc = mustOk(ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Tidy", description: "", category: "DATA_PROCESSING", price: 300, turnaroundHours: 24 }, T0));
  const o = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 300, task: "Top secret client list", criteria: {} }, T0));
  mustOk(ops.actOnOrder(db, owner, o.id, "fund", {}, T0 + 1));
  mustOk(ops.actOnOrder(db, vendor, o.id, "decline", { reason: "Acme owes us money, Ann Private knows why" }, T0 + 2));
  const token = mustOk(ops.shareOrder(db, owner, o.id, "create", T0 + 3)).token!;
  const receipt = ops.publicReceipt(db, token)!;
  const text = JSON.stringify(receipt);
  for (const secret of ["Secret Org", "Ann Private", "Vee Private", "Top secret", "owes us money", vendor.address, "confidential"]) {
    assert.ok(!text.includes(secret), `receipt leaked: ${secret}`);
  }
  // The owner's signing wallet is included on purpose (a signature cannot be checked without it), and only inside `capsule`.
  assert.equal(receipt.capsule?.signer, owner.address);
  assert.ok(!JSON.stringify({ ...receipt, capsule: null }).includes(owner.address), "the owner address appears only in the signature proof");
  assert.ok(!text.includes("confidential job"), "the private task text never leaves the server, only its hash");
  assert.equal(receipt.events.length, 3); // guardian decision, escrow funded, refunded
  assert.equal(verifyEventsSync(receipt.events as never, { headHash: receipt.headHash, count: receipt.eventCount }).ok, true);
});

test("verification links: only participants create them, tokens are unguessable, revoking works", async () => {
  const { db, a } = await scenario();
  const stranger = { address: "0xstranger", role: "owner" as const };
  assert.equal(ops.shareOrder(db, stranger, a.id, "create", T0).ok, false, "a stranger cannot share someone else's order");
  const t1 = mustOk(ops.shareOrder(db, owner, a.id, "create", T0)).token!;
  assert.match(t1, /^[0-9a-f]{32}$/);
  assert.equal(mustOk(ops.shareOrder(db, vendor, a.id, "create", T0)).token, t1, "the same link for both parties");
  assert.ok(ops.publicReceipt(db, t1));
  assert.equal(ops.publicReceipt(db, t1.replace(/.$/, "0") === t1 ? "1".repeat(32) : t1.replace(/.$/, "0")), null, "a wrong token finds nothing");
  assert.equal(ops.publicReceipt(db, "not-a-token"), null);
  assert.equal(ops.publicReceipt(db, "../etc/passwd"), null);
  mustOk(ops.shareOrder(db, owner, a.id, "revoke", T0));
  assert.equal(ops.publicReceipt(db, t1), null, "revoked links stop working");
  assert.notEqual(mustOk(ops.shareOrder(db, owner, a.id, "create", T0)).token, t1, "a new link is a new token");
});

test("time passing (expiry, refunds) is also recorded in the chain and keeps it valid", async () => {
  const { db, agent, svc } = await scenario();
  const o = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 800, task: "x", criteria: {} }, T0 + 100_000));
  mustOk(ops.actOnOrder(db, owner, o.id, "fund", {}, T0 + 101_000));
  ops.advance(db, T0 + 101_000 + 25 * HOUR);
  assert.equal(o.status, "EXPIRED");
  assert.equal(db.events.filter((e) => e.orderId === o.id).at(-1)!.type, "EXPIRED_REFUNDED");
  assert.equal(ops.verifyAll(db).ok, true);
});
