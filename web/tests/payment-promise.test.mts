import assert from "node:assert/strict";
import { test } from "node:test";
import type { Service } from "../lib/market.ts";
import { releaseDeadline, reviewWindowMs, HOUR } from "../lib/market.ts";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

/**
 * Payment promise: money is in escrow before work starts, and an owner who goes silent after a good delivery cannot hold
 * the vendor's payment back past the review window. A delivery that failed its checks is never paid automatically.
 */
const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendorAddr = "0xvendorpromise0000000000000000000000001";
const vendor = { address: vendorAddr, role: "vendor" as const };
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });
const WINDOW = 72 * HOUR;

async function deliveredOrder(criteria: unknown, text: string) {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme", contact: "Ann" }, T0);
  ops.createAccount(db, vendor, { org: "CleanCo", contact: "Vic", category: "DATA_PROCESSING" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendorAddr)!, { title: "CSV Clean", description: "Clean data", category: "DATA_PROCESSING", price: 500, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  const agent = await addSigned(db, ownerAcct, { task: "clean data", category: "DATA_PROCESSING", budget: 5000, parentId: null, ttlHours: 168 }, T0);
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean it", criteria }, T0 + 100);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 200).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "accept", {}, T0 + 300).ok);
  const sent = ops.actOnOrder(db, vendor, o.data.id, "submit", { name: "out.csv", text }, T0 + 400);
  assert.ok(sent.ok);
  return { db, id: o.data.id, order: () => db.orders.find((x) => x.id === o.data.id)! };
}

test("a good delivery gets a release deadline of the review window", async () => {
  const { order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  assert.equal(order().releaseBy, T0 + 400 + WINDOW);
  assert.equal(releaseDeadline(order()), T0 + 400 + WINDOW);
});

test("nothing is released before the deadline", async () => {
  const { db, order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  ops.advance(db, T0 + 400 + WINDOW - 1);
  assert.equal(order().status, "SUBMITTED");
});

test("a silent owner: a delivery that passed its checks is released to the vendor automatically, and the chain still verifies", async () => {
  const { db, order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  assert.equal(ops.advance(db, T0 + 400 + WINDOW + 1), true);
  const o = order();
  assert.equal(o.status, "RELEASED");
  assert.equal(o.autoReleased, true);
  assert.equal(o.closedAt, T0 + 400 + WINDOW + 1);
  const ev = db.events.filter((e) => e.orderId === o.id).at(-1)!;
  assert.equal(ev.type, "PAYMENT_RELEASED");
  assert.equal(ev.actor, "system");
  assert.equal(ev.payload.auto, true);
  assert.ok(db.signals.some((s) => s.type === "paid" && s.vendor === vendorAddr), "counts as a real paid job");
  assert.ok(ops.verifyAll(db).ok, "hash chain intact after the automatic release");
  // Running the clock again changes nothing.
  assert.equal(ops.advance(db, T0 + 400 + WINDOW + 5), false);
});

test("a delivery that FAILED its checks is never paid automatically; it is held for the owner or Court", async () => {
  const { db, order } = await deliveredOrder({ format: "json", minChars: 5 }, "this is not json at all");
  assert.ok(order().deliverable!.checks.some((c) => !c.ok), "the test delivery really fails a check");
  const eventsBefore = db.events.length;
  assert.equal(ops.advance(db, T0 + 400 + WINDOW + 1), true);
  assert.equal(order().status, "SUBMITTED");
  assert.equal(order().releaseHeld, true);
  assert.equal(db.events.length, eventsBefore, "nothing is written to the record for a held order");
  assert.equal(ops.advance(db, T0 + 400 + WINDOW + 2), false, "the hold is only flagged once");
  // The owner can still decide at any time.
  const paid = ops.actOnOrder(db, owner, order().id, "release", {}, T0 + 400 + WINDOW + 3);
  assert.ok(paid.ok && paid.data.status === "RELEASED" && !paid.data.autoReleased);
});

test("sending a delivery back stops the clock, and the next delivery starts a fresh one", async () => {
  const { db, id, order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  assert.ok(ops.actOnOrder(db, owner, id, "reject", { reason: "Missing rows" }, T0 + 1_000).ok);
  assert.equal(order().releaseBy, undefined);
  assert.equal(ops.advance(db, T0 + 1_000 + 10 * HOUR), false, "no automatic payment while the vendor is fixing it");
  assert.equal(order().status, "REJECTED");
  assert.ok(ops.actOnOrder(db, vendor, id, "submit", { name: "out2.csv", text: "id,name\n1,Al\n2,Bo\n3,Cy\n" }, T0 + 2_000).ok);
  assert.equal(order().releaseBy, T0 + 2_000 + WINDOW);
});

test("a dispute stops the promise clock", async () => {
  const { db, id, order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  assert.ok(ops.actOnOrder(db, owner, id, "dispute", { reason: "Half the rows are wrong", vendorPct: 50 }, T0 + 1_000).ok);
  assert.equal(order().releaseBy, undefined);
  ops.advance(db, T0 + 400 + WINDOW * 5);
  assert.equal(order().status, "DISPUTED");
});

test("older delivered orders with no stored deadline are measured from the delivery time", async () => {
  const { db, order } = await deliveredOrder({ format: "csv", minChars: 5 }, "id,name\n1,Al\n2,Bo\n");
  delete order().releaseBy;
  assert.equal(releaseDeadline(order()), T0 + 400 + WINDOW);
  ops.advance(db, T0 + 400 + WINDOW + 1);
  assert.equal(order().status, "RELEASED");
});

test("REVIEW_WINDOW_HOURS is honoured and clamped to between a minute and the 15-day legal limit", () => {
  const prev = process.env.REVIEW_WINDOW_HOURS;
  try {
    delete process.env.REVIEW_WINDOW_HOURS;
    assert.equal(reviewWindowMs(), 72 * HOUR);
    process.env.REVIEW_WINDOW_HOURS = "0.05";
    assert.equal(reviewWindowMs(), 0.05 * HOUR);
    process.env.REVIEW_WINDOW_HOURS = "100000";
    assert.equal(reviewWindowMs(), 15 * 24 * HOUR);
    process.env.REVIEW_WINDOW_HOURS = "-4";
    assert.equal(reviewWindowMs(), 72 * HOUR);
    process.env.REVIEW_WINDOW_HOURS = "abc";
    assert.equal(reviewWindowMs(), 72 * HOUR);
  } finally {
    if (prev === undefined) delete process.env.REVIEW_WINDOW_HOURS;
    else process.env.REVIEW_WINDOW_HOURS = prev;
  }
});
