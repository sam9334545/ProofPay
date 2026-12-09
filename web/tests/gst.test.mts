import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInvoice, checkGstin, fiscalYear, gstinCheckChar, invoiceNumber, renderInvoiceHtml, splitGst } from "../lib/gst.ts";
import { gstinMessage } from "../lib/gstin.ts";
import type { Service } from "../lib/market.ts";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";
import { addSigned, otherAcct, ownerAcct, sessionOf } from "./helpers.mts";

/** A GSTIN with a correct check character for the given first 14 characters. */
const make = (first14: string) => first14 + gstinCheckChar(first14);

test("a widely published sample GSTIN passes, which confirms the check-character algorithm", () => {
  const c = checkGstin("27AAPFU0939F1ZV");
  assert.equal(c.valid, true);
  assert.equal(c.state, "Maharashtra");
  assert.equal(c.pan, "AAPFU0939F");
});

test("GSTIN checks: lower case and spaces are tolerated; wrong length, state, structure or check character are caught", () => {
  assert.equal(checkGstin("  27aapfu0939f1zv ").valid, true);
  assert.equal(checkGstin("27AAPFU0939F1ZX").checksumOk, false, "wrong check character");
  assert.equal(checkGstin("27AAPFU0939F1ZX").formatOk, true);
  assert.equal(checkGstin("27AAPFU0939F1Z").formatOk, false, "too short");
  assert.equal(checkGstin("00AAPFU0939F1ZV").formatOk, false, "no state 00");
  assert.equal(checkGstin("39AAPFU0939F1ZV").formatOk, false, "no state 39");
  assert.equal(checkGstin("27AAPFU0939F1AV").formatOk, false, "14th character must be Z");
  assert.equal(checkGstin("").valid, false);
  assert.equal(checkGstin(undefined).valid, false);
  assert.match(gstinMessage(checkGstin("27AAPFU0939F1ZV")), /Maharashtra.*Not checked against the GST portal/);
  assert.match(gstinMessage(checkGstin("hello")), /not in GSTIN format/);
  assert.match(gstinMessage(checkGstin("27AAPFU0939F1ZX")), /check character does not match/);
  assert.equal(gstinMessage(checkGstin("")), "");
});

test("GST split: same state is CGST+SGST, different states is IGST, unknown is a plain GST line", () => {
  const intra = splitGst(1180, "27", "27");
  assert.deepEqual([intra.kind, intra.taxable, intra.cgst, intra.sgst, intra.igst], ["intra", 1000, 90, 90, 0]);
  const inter = splitGst(1180, "27", "29");
  assert.deepEqual([inter.kind, inter.taxable, inter.cgst, inter.sgst, inter.igst], ["inter", 1000, 0, 0, 180]);
  const unknown = splitGst(1180, "27", null);
  assert.deepEqual([unknown.kind, unknown.gst, unknown.cgst, unknown.igst], ["unknown", 180, 0, 0]);
});

test("GST split always adds back to the total to the paisa, for awkward amounts too", () => {
  for (const total of [1, 7, 99.99, 500, 1234.56, 99999.99, 0.5, 1400, 333.33]) {
    for (const [a, b] of [["27", "27"], ["27", "29"], [null, null]] as const) {
      const t = splitGst(total, a, b);
      assert.equal(Math.round((t.taxable + t.gst) * 100), Math.round(total * 100), `taxable+gst for ${total}`);
      if (t.kind === "intra") assert.equal(Math.round((t.cgst + t.sgst) * 100), Math.round(t.gst * 100), `cgst+sgst for ${total}`);
    }
  }
});

test("fiscal year runs April to March in IST", () => {
  assert.equal(fiscalYear(Date.parse("2027-03-31T10:00:00+05:30")), "2026-27");
  assert.equal(fiscalYear(Date.parse("2027-04-01T00:30:00+05:30")), "2027-28");
  assert.equal(fiscalYear(Date.parse("2026-12-09T12:00:00Z")), "2026-27");
  assert.equal(invoiceNumber("ord1", Date.parse("2026-12-09T12:00:00Z")), invoiceNumber("ord1", Date.parse("2026-12-09T12:00:00Z")), "stable");
  assert.notEqual(invoiceNumber("ord1", 1), invoiceNumber("ord2", 1));
  assert.match(invoiceNumber("ord1", Date.parse("2026-12-09T12:00:00Z")), /^PP\/2026-27\/[0-9A-F]{8}$/);
});

const paid = { id: "o1", serviceTitle: "CSV clean", category: "DATA_PROCESSING" as const, amount: 1180, status: "RELEASED", closedAt: Date.parse("2026-12-09T12:00:00Z") };
const vendorAcct = { org: "CleanCo", gst: make("27AAPFU0939F1Z") };
const ownerSame = { org: "Acme Pvt Ltd", gst: make("27ABCDE1234F1Z") };
const ownerOther = { org: "Bengaluru Co", gst: make("29ABCDE1234F1Z") };

test("an unpaid order has no invoice; a paid one does; a court split invoices only the vendor's share", () => {
  assert.equal(buildInvoice({ ...paid, status: "ACCEPTED" }, vendorAcct, ownerSame, "v", "o"), null);
  assert.equal(buildInvoice({ ...paid, status: "REFUNDED" }, vendorAcct, ownerSame, "v", "o"), null);
  const full = buildInvoice(paid, vendorAcct, ownerSame, "v", "o")!;
  assert.equal(full.tax.total, 1180);
  assert.equal(full.tax.kind, "intra");
  const split = buildInvoice({ ...paid, status: "SPLIT_SETTLED", dispute: { vendorPayout: 590 } }, vendorAcct, ownerSame, "v", "o")!;
  assert.equal(split.tax.total, 590);
  assert.equal(split.settlement, "SPLIT_SETTLED");
  assert.equal(buildInvoice({ ...paid, status: "SPLIT_SETTLED", dispute: { vendorPayout: 0 } }, vendorAcct, ownerSame, "v", "o"), null, "nothing was paid, nothing to invoice");
});

test("invoice: IGST across states, plain GST when a GSTIN is missing or wrong, names fall back to the order's", () => {
  assert.equal(buildInvoice(paid, vendorAcct, ownerOther, "v", "o")!.tax.kind, "inter");
  assert.equal(buildInvoice(paid, vendorAcct, { org: "No GST Co" }, "v", "o")!.tax.kind, "unknown");
  assert.equal(buildInvoice(paid, vendorAcct, { org: "Bad", gst: "27AAPFU0939F1ZX" }, "v", "o")!.tax.kind, "unknown");
  const bare = buildInvoice(paid, null, null, "Vendor Fallback", "Owner Fallback")!;
  assert.equal(bare.supplier.name, "Vendor Fallback");
  assert.equal(bare.recipient.name, "Owner Fallback");
});

test("rendered invoice: marked simulated, shows the right tax lines, and escapes anything a user typed", () => {
  const evil = buildInvoice({ ...paid, serviceTitle: '<img src=x onerror=alert(1)>' }, { org: '<script>alert("x")</script>', gst: vendorAcct.gst }, ownerSame, "v", "o")!;
  const html = renderInvoiceHtml(evil);
  assert.match(html, /SIMULATED · DemoINR has no real value/);
  assert.match(html, /CGST @ 9%/);
  assert.match(html, /SGST @ 9%/);
  assert.doesNotMatch(html, /<script>alert/, "script tag in a name is escaped");
  assert.doesNotMatch(html, /<img src=x/, "markup in a title is escaped");
  assert.match(html, /&lt;script&gt;/);
  assert.match(renderInvoiceHtml(buildInvoice(paid, vendorAcct, ownerOther, "v", "o")!), /IGST @ 18%/);
  assert.match(renderInvoiceHtml(buildInvoice(paid, vendorAcct, { org: "X" }, "v", "o")!), /GSTIN not provided/);
  assert.match(renderInvoiceHtml(buildInvoice(paid, vendorAcct, { org: "X", gst: "27AAPFU0939F1ZX" }, "v", "o")!), /GSTIN unverified/);
});

/* ---- through the real order flow ---- */
const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const stranger = sessionOf(otherAcct);
const vendorAddr = "0xvendorgst00000000000000000000000000001";
const vendor = { address: vendorAddr, role: "vendor" as const };
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });

test("invoiceFor: only the two sides of a paid order can read it", async () => {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme Pvt Ltd", contact: "Ann", gst: ownerSame.gst }, T0);
  ops.createAccount(db, vendor, { org: "CleanCo", contact: "Vic", gst: vendorAcct.gst, category: "DATA_PROCESSING" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendorAddr)!, { title: "CSV Clean", description: "Clean", category: "DATA_PROCESSING", price: 1180, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  const agent = await addSigned(db, ownerAcct, { task: "clean", category: "DATA_PROCESSING", budget: 5000, parentId: null, ttlHours: 168 }, T0);
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 1180, task: "Clean it", criteria: { format: "csv", minChars: 5 } }, T0 + 100);
  assert.ok(o.ok);
  const id = o.data.id;

  assert.equal(ops.invoiceFor(db, owner, id).ok, false, "not funded yet");
  assert.ok(ops.actOnOrder(db, owner, id, "fund", {}, T0 + 200).ok);
  assert.ok(ops.actOnOrder(db, vendor, id, "accept", {}, T0 + 300).ok);
  assert.ok(ops.actOnOrder(db, vendor, id, "submit", { name: "o.csv", text: "id,name\n1,Al\n" }, T0 + 400).ok);
  const early = ops.invoiceFor(db, vendor, id);
  assert.ok(!early.ok && early.status === 409, "delivered but not paid");
  assert.ok(ops.actOnOrder(db, owner, id, "release", {}, T0 + 500).ok);

  for (const who of [owner, vendor]) {
    const r = ops.invoiceFor(db, who, id);
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.data.tax.kind, "intra");
      assert.equal(r.data.tax.taxable, 1000);
      assert.equal(r.data.supplier.name, "CleanCo");
      assert.equal(r.data.recipient.name, "Acme Pvt Ltd");
      assert.equal(r.data.proof.eventCount !== null, true);
    }
  }
  const nope = ops.invoiceFor(db, stranger, id);
  assert.ok(!nope.ok && nope.status === 404, "a stranger learns nothing, not even that the order exists");
  const wrongRole = ops.invoiceFor(db, { address: owner.address, role: "vendor" }, id);
  assert.ok(!wrongRole.ok, "the owner's wallet acting as a vendor is not the vendor of this order");
});
