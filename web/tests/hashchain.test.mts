import assert from "node:assert/strict";
import { test } from "node:test";
import { GENESIS, canonical, eventBody, sha256Hex, verifyEvents, type ChainEvent, type Payload } from "../lib/hashchain.ts";
import { LEDGER_GENESIS, linkToLedger, makeChainEvent, rebuildLedger, sha256, verifyEventsSync, verifyLedger, type LedgerHead, type LedgerLinked } from "../lib/hashchain-sync.ts";

const T = 1_700_000_000_000;

function chain(orderId: string, n: number, ledger?: { head: LedgerHead | null }): LedgerLinked[] {
  const out: LedgerLinked[] = [];
  let prev: ChainEvent | undefined;
  for (let i = 0; i < n; i++) {
    const e: LedgerLinked = makeChainEvent(prev, orderId, ["GUARDIAN_DECISION", "ESCROW_FUNDED", "VENDOR_ACCEPTED", "DELIVERED", "PAYMENT_RELEASED"][i % 5], i % 2 ? "owner" : "vendor", { amount: 1000 + i, note: `n${i}`, ok: true, nothing: null }, T + i * 1000);
    if (ledger) ledger.head = linkToLedger(e, ledger.head);
    out.push(e);
    prev = e;
  }
  return out;
}
const copy = <A,>(x: A): A => JSON.parse(JSON.stringify(x));

test("known answer: the format of a hash never changes by accident", async () => {
  const e = makeChainEvent(undefined, "or_known", "ESCROW_FUNDED", "owner", { amount: 1400, demo: false }, 1_700_000_000_000);
  // If this changes, every stored record and every shared receipt would stop verifying.
  assert.equal(e.prevHash, GENESIS);
  assert.equal(e.hash, "a24af8161f07a0934cd604ec274a8fccac500a2fd9feb8272616ff8db17b755f");
  assert.equal(e.hash, await sha256Hex(GENESIS + eventBody(e)));
  assert.equal(eventBody(e), '{"actor":"owner","at":1700000000000,"orderId":"or_known","payload":{"amount":1400,"demo":false},"seq":1,"type":"ESCROW_FUNDED"}');
});

test("canonical JSON ignores key order and nests correctly", () => {
  assert.equal(canonical({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: null } }), '{"a":{"c":null,"d":[3,{"x":2,"y":1}]},"b":1}');
  assert.equal(canonical({ a: 1, b: 2 }), canonical({ b: 2, a: 1 }));
});

test("browser-style (Web Crypto) and Node-style hashing always agree, including unicode", async () => {
  for (const text of ["", "a", "नमस्ते", "😀 emoji", "line\nbreak", "x".repeat(10_000)]) {
    assert.equal(await sha256Hex(text), sha256(text), `mismatch for ${JSON.stringify(text.slice(0, 12))}`);
  }
  for (const n of [1, 2, 5, 50]) {
    const ev = chain("or_agree", n);
    const a = await verifyEvents(ev);
    const b = verifyEventsSync(ev);
    assert.deepEqual(a, b);
    assert.equal(a.ok, true);
    assert.equal(a.checked, n);
  }
});

test("an empty record is fine, and unexpected leftovers are not", async () => {
  assert.equal((await verifyEvents([])).ok, true);
  assert.equal((await verifyEvents([], { count: 0 })).ok, true);
  assert.equal((await verifyEvents([], { count: 3 })).ok, false);
});

type Tamper = { name: string; apply: (e: LedgerLinked[]) => LedgerLinked[]; badIndex: number };
const tampers: Tamper[] = [
  { name: "edit a payload amount", apply: (e) => { e[2].payload = { ...e[2].payload, amount: 1 }; return e; }, badIndex: 2 },
  { name: "edit the first event", apply: (e) => { e[0].payload = { ...e[0].payload, amount: 9 }; return e; }, badIndex: 0 },
  { name: "change who did it (actor)", apply: (e) => { e[3].actor = e[3].actor === "owner" ? "vendor" : "owner"; return e; }, badIndex: 3 },
  { name: "change the time", apply: (e) => { e[1].at += 1; return e; }, badIndex: 1 },
  { name: "change the event type", apply: (e) => { e[4].type = "SOMETHING_ELSE"; return e; }, badIndex: 4 },
  { name: "overwrite a hash", apply: (e) => { e[2].hash = "0".repeat(64); return e; }, badIndex: 2 },
  { name: "overwrite a prevHash", apply: (e) => { e[3].prevHash = "f".repeat(64); return e; }, badIndex: 3 },
  { name: "change a sequence number", apply: (e) => { e[2].seq = 9; return e; }, badIndex: 2 },
  { name: "swap two events", apply: (e) => { [e[1], e[2]] = [e[2], e[1]]; return e; }, badIndex: 1 },
  { name: "delete a middle event", apply: (e) => { e.splice(2, 1); return e; }, badIndex: 2 },
  { name: "delete the first event", apply: (e) => { e.shift(); return e; }, badIndex: 0 },
  { name: "insert an event from another order", apply: (e) => { e.splice(2, 0, chain("or_other", 3)[1]); return e; }, badIndex: 2 },
  { name: "replay an old event at the end", apply: (e) => { e.push(copy(e[1])); return e; }, badIndex: 6 },
  { name: "recompute one hash but not the ones after it", apply: (e) => { e[1].payload = { amount: 5 }; e[1].hash = sha256(e[1].prevHash + eventBody(e[1])); return e; }, badIndex: 2 },
];

for (const t of tampers) {
  test(`tamper detected: ${t.name}`, async () => {
    const tampered = t.apply(copy(chain("or_t", 6)));
    const browser = await verifyEvents(tampered);
    const node = verifyEventsSync(tampered);
    assert.equal(browser.ok, false, "browser-style check must fail");
    assert.equal(node.ok, false, "node check must fail");
    assert.equal(browser.badIndex, t.badIndex, `points at event ${t.badIndex}: ${browser.reason}`);
    assert.deepEqual(browser, node);
  });
}

test("deleting the NEWEST events leaves a valid shorter chain, so the recorded head is what catches it", async () => {
  const full = chain("or_trunc", 6);
  const head = { headHash: full.at(-1)!.hash, count: full.length };
  const cut = full.slice(0, 4);
  assert.equal((await verifyEvents(cut)).ok, true, "a shorter chain on its own looks fine, that is the weakness");
  const caught = await verifyEvents(cut, head);
  assert.equal(caught.ok, false);
  assert.match(caught.reason ?? "", /removed or added/);
  assert.equal(verifyEventsSync(cut, head).ok, false);
  // Count right but newest event swapped for a forgery:
  const forged = copy(full);
  forged[5].payload = { amount: 1 };
  forged[5].hash = sha256(forged[5].prevHash + eventBody(forged[5]));
  const r = await verifyEvents(forged, head);
  assert.equal(r.ok, false);
  assert.match(r.reason ?? "", /newest event/);
});

test("global ledger: valid, then catches a deletion anywhere, even across orders", () => {
  const l: { head: LedgerHead | null } = { head: null };
  const a = chain("or_a", 3, l);
  const b = chain("or_b", 3, l);
  const all: LedgerLinked[] = [a[0], b[0], a[1], b[1], a[2], b[2]]; // interleaved as they would be stored
  // re-link in storage order
  const stored = copy(all);
  const head = rebuildLedger(stored);
  assert.equal(head.seq, 6);
  assert.equal(verifyLedger(stored, head).ok, true);

  const deletedMiddle = copy(stored); deletedMiddle.splice(2, 1);
  assert.equal(verifyLedger(deletedMiddle, head).ok, false);

  const deletedLast = copy(stored); deletedLast.pop();
  const r = verifyLedger(deletedLast, head);
  assert.equal(r.ok, false);
  assert.match(r.reason ?? "", /recorded head/);

  const reordered = copy(stored); [reordered[0], reordered[1]] = [reordered[1], reordered[0]];
  assert.equal(verifyLedger(reordered, head).ok, false);

  const edited = copy(stored); edited[3].hash = "a".repeat(64);
  assert.equal(verifyLedger(edited, head).ok, false);
  assert.equal(verifyLedger([], null).ok, true);
  assert.equal(LEDGER_GENESIS, "LEDGER_GENESIS");
});

test("adopting an old record: events written before the ledger get linked once", () => {
  const legacy = chain("or_legacy", 4); // no ledger fields
  assert.ok(legacy.every((e) => e.ghash === undefined));
  const head = rebuildLedger(legacy);
  assert.equal(head.seq, 4);
  assert.equal(verifyLedger(legacy, head).ok, true);
  // rebuilding again gives the same answer (idempotent)
  assert.deepEqual(rebuildLedger(legacy), head);
});

test("changing a payload never changes an earlier event's hash, only later ones", async () => {
  const base = chain("or_prop", 5);
  const edited = copy(base);
  edited[2].payload = { amount: 77 };
  edited[2].hash = sha256(edited[2].prevHash + eventBody(edited[2]));
  assert.equal(edited[1].hash, base[1].hash);
  assert.notEqual(edited[2].hash, base[2].hash);
  assert.equal(edited[3].prevHash, base[2].hash, "the next event still points at the OLD hash, which is the proof");
});

test("payload types survive a JSON round trip (what a public receipt does) with the same hashes", async () => {
  const ev = chain("or_json", 7);
  const wire = JSON.parse(JSON.stringify(ev.map(({ seq, orderId, type, actor, at, payload, prevHash, hash }) => ({ seq, orderId, type, actor, at, payload, prevHash, hash })))) as ChainEvent[];
  assert.equal((await verifyEvents(wire, { count: 7, headHash: ev.at(-1)!.hash })).ok, true);
  void ({} as Payload);
});
