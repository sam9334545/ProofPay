import assert from "node:assert/strict";
import { test } from "node:test";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { buyerOffer, floorOf, topK, vendorCounter } from "../lib/negotiate.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const V = (n: number) => ({ address: `0xvendor${String(n).padStart(33, "0")}`, role: "vendor" as const });
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });
const mustOk = <T,>(r: ops.Res<T>): T => { assert.ok(r.ok, r.ok ? "" : r.error); return (r as { ok: true; data: T }).data; };

async function market(specs: { ask: number; floor?: number; auto?: boolean; hours?: number; questions?: string[] }[], budget = 9000, policy?: object) {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme", contact: "Ann" }, T0);
  const agent = await addSigned(db, ownerAcct, { task: "clean data", category: "DATA_PROCESSING", budget, parentId: null, ttlHours: 48, ...(policy ? { policy } : {}) } as never, T0);
  const svcs = specs.map((sp, i) => {
    const v = V(i + 1);
    ops.createAccount(db, v, { org: `Vendor ${i + 1}`, contact: "x", category: "DATA_PROCESSING" }, T0);
    return mustOk(ops.saveService(db, db.accounts.find((a) => a.address === v.address)!, { title: `Clean CSVs ${i + 1}`, description: "data cleaning", category: "DATA_PROCESSING", price: sp.ask, floorPrice: sp.floor ?? null, autoNegotiate: sp.auto, turnaroundHours: sp.hours ?? 24, questions: sp.questions }, T0));
  });
  return { db, agent, svcs };
}

test("topK returns the k best, in order, for any input", () => {
  for (let run = 0; run < 200; run++) {
    const xs = Array.from({ length: 1 + Math.floor(Math.random() * 40) }, () => Math.floor(Math.random() * 100));
    const k = 1 + Math.floor(Math.random() * 5);
    assert.deepEqual(topK(xs, k, (x) => x), [...xs].sort((a, b) => b - a).slice(0, k));
  }
});

test("offers never leave the safe range and move the right way", () => {
  for (let run = 0; run < 300; run++) {
    const ask = 100 + Math.random() * 900;
    const floor = ask * (0.5 + Math.random() * 0.5);
    const limit = ask * (0.3 + Math.random() * 1.2);
    let lastB = 0;
    let lastV = Infinity;
    for (let i = 1; i <= 5; i++) {
      const b = buyerOffer(i, 5, ask, limit);
      const v = vendorCounter(i, 5, ask, floor);
      assert.ok(b <= Math.min(ask, limit) + 0.01, "buyer never exceeds its limit or the ask");
      assert.ok(v >= floor - 0.01 && v <= ask + 0.01, "vendor never goes below its floor");
      assert.ok(b >= lastB - 0.01 && v <= lastV + 0.01, "both sides only concede");
      lastB = b;
      lastV = v;
    }
  }
});

test("the agent negotiates a price between the floor and the ask, inside its ceiling", async () => {
  const { db, agent } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  assert.equal(n.status, "AGREED");
  assert.ok(n.chosen!.price >= 350 && n.chosen!.price <= 500);
  assert.ok(n.chosen!.price <= n.ceiling);
  assert.ok(n.threads[0].rounds.length <= n.maxRounds * 2);
});

test("only the best three vendors are talked to, and the cheapest agreed deal wins", async () => {
  const { db, agent, svcs } = await market([
    { ask: 800, floor: 700 },
    { ask: 600, floor: 400 },
    { ask: 700, floor: 500 },
    { ask: 900, floor: 800 },
    { ask: 650, floor: 450 },
  ]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  assert.ok(n.threads.length <= 3);
  assert.equal(n.status, "AGREED");
  const agreed = n.threads.filter((t) => t.state === "AGREED").map((t) => t.price!);
  assert.equal(n.chosen!.price, Math.min(...agreed));
  assert.ok(n.threads.every((t) => svcs.some((s) => s.id === t.serviceId)));
});

test("a vendor whose floor is above the agent's ceiling is never offered a deal", async () => {
  const { db, agent } = await market([{ ask: 5000, floor: 4000 }], 9000, { perTxCap: 1000 });
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  assert.equal(n.status, "FAILED");
  assert.equal(n.threads.length, 0);
});

test("a request can lower the ceiling but never raise it past the agent's real limit", async () => {
  const { db, agent } = await market([{ ask: 500, floor: 350 }], 1000, { perTxCap: 600 });
  const up = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id, ceiling: 99999 }, T0 + 1000));
  assert.equal(up.ceiling, 600);
  const down = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id, ceiling: 360 }, T0 + 2000));
  assert.equal(down.ceiling, 360);
});

test("the Guardian still checks the negotiated order, and the vendor's floor stays private", async () => {
  const { db, agent, svcs } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  const o = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, amount: 1, negotiationId: n.id }, T0 + 2000));
  assert.equal(o.amount, n.chosen!.price, "the price comes from the stored deal, not the request");
  assert.notEqual(o.status, "BLOCKED");
  assert.ok(o.amount < 500, "bought below the asking price");
  mustOk(ops.actOnOrder(db, owner, o.id, "fund", {}, T0 + 3000)); // the re-check at funding passes too
  assert.equal(db.negotiations[0].status, "ORDERED");
  assert.equal(ops.verifyAll(db).ok, true);
  // Without a negotiation the same low price is blocked.
  const direct = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, amount: o.amount, task: "x" }, T0 + 4000));
  assert.equal(direct.status, "BLOCKED");
  // A buyer never sees the floor.
  assert.equal("floorPrice" in ops.publicService(svcs[0], owner.address), false);
  assert.equal("floorPrice" in ops.publicService(svcs[0], svcs[0].vendor), true);
});

test("a deal cannot be ordered after it expires, for another service, or twice", async () => {
  const { db, agent, svcs } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  const late = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, n.expiresAt + 1);
  assert.equal(late.ok, false);
  mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, T0 + 2000));
  assert.equal(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, T0 + 3000).ok, false);
});

test("a vendor who wants to approve by hand holds the deal until they do", async () => {
  const { db, agent, svcs } = await market([{ ask: 500, floor: 350, auto: false }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  assert.equal(n.status, "ESCALATED");
  assert.equal(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, T0 + 1500).ok, false);
  mustOk(ops.vendorDecide(db, { address: svcs[0].vendor, role: "vendor" }, n.id, "approve", T0 + 2000));
  assert.equal(db.negotiations[0].status, "AGREED");
  mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, T0 + 3000));
});

test("revoking the agent cancels its waiting deals", async () => {
  const { db, agent } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  mustOk(ops.revokeAgent(db, owner.address, agent.id));
  assert.equal(db.negotiations.find((x) => x.id === n.id)!.status, "CANCELLED");
  assert.equal(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 2000).ok, false);
});

test("listings with no floor are take-it-or-leave-it at the asking price", () => {
  assert.equal(floorOf({ price: 500, floorPrice: undefined }), 500);
  assert.equal(floorOf({ price: 500, floorPrice: 600 }), 500);
  assert.equal(floorOf({ price: 500, floorPrice: 400 }), 400);
});

test("the agent asks its owner only what the shortlisted vendors need, once, and bargains after the answers", async () => {
  const { db, agent } = await market([
    { ask: 500, floor: 350, questions: ["About how many rows are in the file?"] },
    { ask: 600, floor: 400, questions: ["about how many rows are in the file?", "Which columns matter most?"] },
    { ask: 650, floor: 450 },
  ]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  assert.equal(n.status, "QUESTIONS");
  assert.equal(n.threads.length, 0, "no bargaining before the answers");
  assert.equal(n.questions!.length, 2, "the same question from two vendors is asked once");
  assert.equal(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: db.services[0].id, negotiationId: n.id }, T0 + 1500).ok, false);

  const incomplete = ops.answerNegotiation(db, owner, n.id, { [n.questions![0].key]: "20,000" }, T0 + 2000);
  assert.equal(incomplete.ok, false, "every question must be answered");

  const answers = Object.fromEntries(n.questions!.map((q) => [q.key, "20,000"]));
  const done = mustOk(ops.answerNegotiation(db, owner, n.id, answers, T0 + 3000));
  assert.equal(done.status, "AGREED");
  assert.equal(done.id, n.id);
  assert.equal(done.ceiling, n.ceiling, "the ceiling does not change");
  assert.ok(done.threads.every((t) => t.answers === undefined || t.answers.every((a) => a.a === "20,000")));
  assert.equal(db.negotiations.length, 1);
});

test("a vendor with no questions never causes one", async () => {
  const { db, agent } = await market([{ ask: 500, floor: 350 }]);
  assert.equal(mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000)).status, "AGREED");
});

test("the spend review shows what was saved and flags vendors with no finished jobs", async () => {
  const { db, agent, svcs } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  const o = mustOk(ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svcs[0].id, negotiationId: n.id }, T0 + 2000));
  mustOk(ops.actOnOrder(db, owner, o.id, "fund", {}, T0 + 3000));
  const r = ops.spendReview(db, owner, T0 + 4000);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].negotiated, true);
  assert.equal(r.rows[0].saved, Math.round((500 - o.amount) * 100) / 100);
  assert.ok(r.rows[0].flags.includes("Vendor has no finished jobs yet"));
  assert.equal(r.totals.spent, o.amount);
});

test("narration is saved as extra wording and never touches prices or the hash", async () => {
  const { db, agent } = await market([{ ask: 500, floor: 350 }]);
  const n = mustOk(ops.startNegotiation(db, owner, { agentId: agent.id }, T0 + 1000));
  const before = JSON.stringify(n.threads[0].rounds.map((r) => [r.price, r.note, r.hash]));
  const lines = n.threads.map((t) => t.rounds.map((r) => `Hello, ${r.price}`));
  mustOk(ops.saveNarration(db, owner, n.id, lines));
  const after = db.negotiations[0];
  assert.equal(JSON.stringify(after.threads[0].rounds.map((r) => [r.price, r.note, r.hash])), before);
  assert.ok(after.threads[0].rounds.every((r) => r.say?.startsWith("Hello")));
});
