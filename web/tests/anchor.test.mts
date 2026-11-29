import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeAnchor, encodeAnchor, matchAnchor, orderKey } from "../lib/anchor.ts";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const HEAD = "a24af8161f07a0934cd604ec274a8fccac500a2fd9feb8272616ff8db17b755f";

test("anchor data round-trips and is exactly 72 bytes", () => {
  const data = encodeAnchor("or_known", HEAD, 5);
  assert.equal((data.length - 2) / 2, 72);
  assert.deepEqual(decodeAnchor(data), { orderKey: orderKey("or_known"), headHash: HEAD, count: 5 });
  assert.deepEqual(decodeAnchor(encodeAnchor("or_known", HEAD, 0xffffffff))?.count, 0xffffffff);
});

test("malformed anchors are rejected", () => {
  assert.throws(() => encodeAnchor("o", "zz", 1));
  assert.throws(() => encodeAnchor("o", HEAD, 0));
  assert.equal(decodeAnchor("0x1234"), null);
  assert.equal(decodeAnchor("not hex"), null);
  assert.equal(decodeAnchor(encodeAnchor("o", HEAD, 1).replace("0x50504131", "0x50504132")), null);
});

test("matching compares the order, the head and the count", () => {
  const tx = { input: encodeAnchor("or_known", HEAD, 5), blockNumber: "0x10" };
  assert.deepEqual(matchAnchor(tx, { orderId: "or_known", headHash: HEAD, count: 5 }), { ok: true, reason: "The on-chain anchor matches this record.", block: 16 });
  assert.equal(matchAnchor(tx, { orderId: "or_other", headHash: HEAD, count: 5 }).ok, false);
  assert.equal(matchAnchor(tx, { orderId: "or_known", headHash: "b".repeat(64), count: 5 }).ok, false);
  assert.equal(matchAnchor(tx, { orderId: "or_known", headHash: HEAD, count: 6 }).ok, false);
  assert.equal(matchAnchor({ ...tx, blockNumber: null }, { orderId: "or_known", headHash: HEAD, count: 5 }).ok, false);
  assert.equal(matchAnchor({ input: "0x00", blockNumber: "0x1" }, { orderId: "or_known", headHash: HEAD, count: 5 }).ok, false);
  assert.equal(matchAnchor(null, { orderId: "or_known", headHash: HEAD, count: 5 }).ok, false);
});

test("a tampered record is refused for anchoring, and recorded anchors reach the public receipt", async () => {
  const T0 = 1_700_000_000_000;
  const db: Db = { version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] };
  const owner = sessionOf(ownerAcct);
  ops.createAccount(db, owner, { org: "Acme", contact: "A" }, T0);
  const agent = await addSigned(db, ownerAcct, { task: "research report", category: "RESEARCH", budget: 1000, parentId: null, ttlHours: 24 }, T0);
  const vendorAcct = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
  ops.createAccount(db, vendorAcct, { org: "Vee", contact: "V", category: "RESEARCH" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendorAcct.address)!, { title: "Research", description: "x", category: "RESEARCH", price: 100, turnaroundHours: 24 }, T0) as { ok: true; data: { id: string; price: number } }).data;
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: svc.price, task: "research" }, T0 + 5);
  assert.ok(o.ok);
  const id = (o as { ok: true; data: { id: string } }).data.id;
  const plan = ops.anchorPlan(db, owner, id);
  assert.ok(plan.ok);
  const p = (plan as { ok: true; data: { headHash: string; count: number; alreadyDone: unknown } }).data;
  assert.equal(p.alreadyDone, null);
  assert.ok(ops.anchorRecord(db, owner, id, { tx: "0x" + "ab".repeat(32), block: 7, headHash: p.headHash, count: p.count }, T0 + 9).ok);
  const again = ops.anchorPlan(db, owner, id);
  assert.ok(again.ok && (again as { ok: true; data: { alreadyDone: unknown } }).data.alreadyDone);
  const share = ops.shareOrder(db, owner, id, "create", T0 + 10);
  const token = (share as { ok: true; data: { token: string } }).data.token;
  assert.equal(ops.publicReceipt(db, token)?.anchors.length, 1);
  db.events.find((e) => e.orderId === id)!.payload = { decision: "APPROVE", amount: 1 };
  assert.equal(ops.anchorPlan(db, owner, id).ok, false);
});
