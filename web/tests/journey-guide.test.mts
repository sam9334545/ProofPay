import assert from "node:assert/strict";
import test from "node:test";
import { journeyScene, vendorScene } from "../lib/guide.ts";

const base = { phase: "idle", talked: false, auto: false, tab: "agents", orders: 0 } as const;

test("the buyer's tour follows asking, watching, ordering and the proof", () => {
  assert.equal(journeyScene(base).id, "journey:ask");
  assert.equal(journeyScene({ ...base, phase: "ready" }).targets[0], "choose-mode");
  assert.equal(journeyScene({ ...base, phase: "working" }).targets.length, 0);
  assert.equal(journeyScene({ ...base, phase: "planned", talked: true }).targets[0], "place-order");
  assert.equal(journeyScene({ ...base, orders: 1, tab: "orders" }).targets[0], "tab-proof");
  assert.equal(journeyScene({ ...base, orders: 1, tab: "proof" }).step, 3);
  assert.equal(journeyScene({ ...base, orders: 1, seenProof: true }).id, "journey:problems");
  assert.equal(journeyScene({ ...base, orders: 1, seenProof: true, done: true }).id, "journey:done");
});

test("the seller's tour starts with verification, then the listing, then waiting", () => {
  assert.equal(vendorScene({ verified: false, services: 0, tab: "requests", orders: [] }).id, "vendor:verify");
  assert.equal(vendorScene({ verified: true, services: 0, tab: "requests", orders: [] }).targets[0], "vtab-services");
  assert.equal(vendorScene({ verified: true, services: 1, tab: "requests", orders: [] }).id, "vendor:wait");
});
