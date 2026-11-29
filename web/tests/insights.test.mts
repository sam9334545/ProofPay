import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../lib/agents.ts";
import { PRIVACY_FLOOR, categoryStats, digest, median, normaliseQuery, opportunities, position, range, topSearches } from "../lib/insights.ts";
import type { Service } from "../lib/market.ts";
import type { Db, Signal } from "../lib/market-store.ts";
import { scoreService, searchServices, tokenize, trustScore, type Badge } from "../lib/search.ts";
import * as ops from "../lib/market-ops.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const svc = (o: Partial<Service> & { id: string; price: number }): Service => ({ vendor: "v" + o.id, vendorName: "Vendor " + o.id, title: "Service " + o.id, description: "", category: "DATA_PROCESSING", turnaroundHours: 24, active: true, createdAt: NOW, ...o });
const demand = (daysAgo: number, extra: Partial<Signal> = {}): Signal => ({ at: NOW - daysAgo * DAY, type: "demand", category: "DATA_PROCESSING", ...extra });

test("median and range are right for odd, even and empty lists", () => {
  assert.equal(median([]), 0);
  assert.equal(median([5]), 5);
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.deepEqual(range([100, 300, 200]), { min: 100, median: 200, avg: 200, max: 300, count: 3 });
  assert.equal(range([]), null);
});

test("category stats match a hand-computed example", () => {
  const signals: Signal[] = [
    // this week (last 7 days): 4 requests
    demand(1, { format: "csv", minChars: 400 }), demand(2, { format: "csv", minChars: 600 }), demand(3, { format: "csv", minChars: 500 }), demand(6, { format: "json", minChars: 0 }),
    // the week before: 2 requests
    demand(8, { format: "csv" }), demand(12, { format: "csv" }),
    // a different category must not leak in
    { at: NOW - DAY, type: "demand", category: "DESIGN" },
    // paid: 700, 900, 800 (last 30 days) and one 40 days ago (ignored)
    { at: NOW - 2 * DAY, type: "paid", category: "DATA_PROCESSING", amount: 700 }, { at: NOW - 3 * DAY, type: "paid", category: "DATA_PROCESSING", amount: 900 }, { at: NOW - 5 * DAY, type: "paid", category: "DATA_PROCESSING", amount: 800 }, { at: NOW - 40 * DAY, type: "paid", category: "DATA_PROCESSING", amount: 99999 },
  ];
  const services = [svc({ id: "1", price: 600 }), svc({ id: "2", price: 1000 }), svc({ id: "3", price: 800, vendor: "v1" }), svc({ id: "4", price: 50, active: false }), svc({ id: "5", price: 300, category: "DESIGN" })];
  const agents = [{ category: "DATA_PROCESSING", status: "active", parentId: null, budget: 4000 }, { category: "DATA_PROCESSING", status: "active", parentId: null, budget: 6000 }, { category: "DATA_PROCESSING", status: "revoked", parentId: null, budget: 99999 }] as unknown as Agent[];
  const c = categoryStats(signals, services, agents, "DATA_PROCESSING", NOW);
  assert.equal(c.thisWeek, 4);
  assert.equal(c.lastWeek, 2);
  assert.equal(c.deltaPct, 100);
  assert.equal(c.series.length, 14);
  assert.equal(c.series.reduce((a, b) => a + b, 0), 6, "six requests in the 14 day window");
  assert.equal(c.listings, 3, "paused and other-category listings are excluded");
  assert.equal(c.sellers, 2, "v1 sells two listings but counts once");
  assert.deepEqual(c.listed, { min: 600, median: 800, avg: 800, max: 1000, count: 3 });
  assert.deepEqual(c.paid, { min: 700, median: 800, avg: 800, max: 900, count: 3 });
  assert.deepEqual(c.formats, [{ format: "csv", pct: 83 }, { format: "json", pct: 17 }]);
  assert.equal(c.avgMinChars, 500, "average of 400, 600 and 500; zeros ignored");
  assert.equal(c.avgBudget, 5000, "revoked agents do not count");
});

test("privacy floor: tiny samples reveal no breakdown", () => {
  const few = [demand(1, { format: "csv", minChars: 300 }), demand(2, { format: "json", minChars: 300 })];
  const c = categoryStats(few, [], [], "DATA_PROCESSING", NOW);
  assert.equal(PRIVACY_FLOOR, 3);
  assert.deepEqual(c.formats, []);
  assert.equal(c.avgMinChars, null);
  const searches: Signal[] = [
    ...Array.from({ length: 3 }, (_, i) => ({ at: NOW - i * 1000, type: "search" as const, query: "Clean  CSV!" })),
    ...Array.from({ length: 2 }, () => ({ at: NOW - 1000, type: "search" as const, query: "rare phrase" })),
    { at: NOW - 20 * DAY, type: "search" as const, query: "clean csv" },
  ];
  assert.deepEqual(topSearches(searches, NOW), [{ query: "clean csv", count: 3 }], "normalised, floor of 3, old ones ignored");
  assert.equal(normaliseQuery("  Hello,   WORLD!! "), "hello world");
});

test("no history means no crash and no made-up numbers", () => {
  const c = categoryStats([], [], [], "RESEARCH", NOW);
  assert.equal(c.deltaPct, null);
  assert.equal(c.listed, null);
  assert.equal(c.paid, null);
  assert.equal(c.thisWeek, 0);
  assert.deepEqual(digest([c], [], "RESEARCH"), ["Demand is steady across categories this week."]);
});

test("price position: above, below, in line, unknown, and the suggestion", () => {
  const stats = (paidMedian: number | null) => ({ ...categoryStats([], [], [], "DATA_PROCESSING", NOW), paid: paidMedian ? { min: 1, median: paidMedian, avg: paidMedian, max: 9, count: 5 } : null });
  const mine = (price: number) => svc({ id: "m", price });
  assert.equal(position(mine(1200), stats(800), []).verdict, "above");
  assert.equal(position(mine(1200), stats(800), []).diffPct, 50);
  assert.equal(position(mine(1200), stats(800), []).suggestedPrice, 800);
  assert.equal(position(mine(500), stats(800), []).verdict, "below");
  assert.equal(position(mine(500), stats(800), []).suggestedPrice, 720);
  assert.equal(position(mine(850), stats(800), []).verdict, "inline");
  assert.equal(position(mine(850), stats(null), []).verdict, "unknown");
  const peers = [svc({ id: "a", price: 100 }), svc({ id: "b", price: 900 }), svc({ id: "c", price: 400 }), svc({ id: "d", price: 5000, active: false })];
  assert.equal(position(mine(500), stats(800), peers).cheaperThanPct, 67, "2 of 3 open peers are cheaper");
});

test("opportunities pick high demand with almost no sellers", () => {
  const mk = (category: "RESEARCH" | "DESIGN" | "MARKETING", thisWeek: number, sellers: number) => ({ ...categoryStats([], [], [], category, NOW), thisWeek, sellers });
  const ops1 = opportunities([mk("RESEARCH", 14, 1), mk("DESIGN", 3, 0), mk("MARKETING", 20, 4)]);
  assert.deepEqual(ops1.map((o) => o.category), ["RESEARCH"], "design has too little demand, marketing has too many sellers");
});

test("an empty market is reported honestly: nothing is invented", () => {
  const db = fresh();
  assert.equal(db.signals.length, 0);
  const stats = categoryStats(db.signals, [], [], "DATA_PROCESSING", NOW);
  assert.equal(stats.thisWeek, 0);
  assert.equal(stats.lastWeek, 0);
  assert.equal(stats.deltaPct, null);
  assert.equal(opportunities([stats]).length, 0);
});

/* ------------------------------------------------------------- search */

const badge = (paid: number, pct: number | null, ms: number | null): Badge => ({ paid, acceptancePct: pct, replyMs: ms, isNew: paid === 0 && pct === null });
const catalog = [
  svc({ id: "1", title: "Remove duplicates from CSV files", description: "Deduplicate and clean spreadsheets", price: 700, turnaroundHours: 12, vendorName: "AlphaData" }),
  svc({ id: "2", title: "Logo design", description: "Brand identity", price: 500, category: "DESIGN", turnaroundHours: 48, vendorName: "Pixel Studio" }),
  svc({ id: "3", title: "Clean messy spreadsheets", description: "Fix formats", price: 300, turnaroundHours: 6, vendorName: "TidyCo" }),
  svc({ id: "4", title: "Hidden paused thing", description: "", price: 100, active: false }),
];
const badges = new Map<string, Badge>([["v1", badge(10, 95, 120_000)], ["v2", badge(0, null, null)], ["v3", badge(2, 60, 3_600_000)]]);
const search = (p: Partial<Parameters<typeof searchServices>[2]>) => searchServices(catalog, badges, { q: "", sort: "relevance", ...p }).map((r) => r.service.id);

test("search: tokens, stopwords and synonyms", () => {
  assert.deepEqual(tokenize("I need a Dedupe of the CSV!"), ["dedupe", "csv"]);
  assert.deepEqual(tokenize("   "), []);
  assert.ok(scoreService(catalog[0], tokenize("dedupe")) > 0, "dedupe finds the 'duplicates' listing through a synonym");
  // Same listing, one word: matching it exactly beats matching it only through a related word.
  assert.ok(scoreService(catalog[2], ["dedupe"]) > 0 && scoreService(catalog[2], ["dedupe"]) < scoreService(catalog[2], ["clean"]), "an exact word scores higher than a related one");
  assert.equal(scoreService(catalog[1], tokenize("spreadsheet")), 0);
  assert.equal(scoreService(catalog[1], tokenize("pixel")), 3, "vendor name matches");
});

test("search: filters, sorting and the paused listing never appears", () => {
  assert.deepEqual(search({}).sort(), ["1", "2", "3"], "empty search lists every open service");
  assert.deepEqual(search({ q: "spreadsheet" }).slice().sort(), ["1", "3"]);
  assert.deepEqual(search({ category: "DESIGN" }), ["2"]);
  assert.deepEqual(search({ min: 400, max: 600 }), ["2"]);
  assert.deepEqual(search({ maxHours: 12 }).sort(), ["1", "3"]);
  assert.deepEqual(search({ sort: "price_asc" }), ["3", "2", "1"]);
  assert.deepEqual(search({ sort: "price_desc" }), ["1", "2", "3"]);
  assert.deepEqual(search({ sort: "fastest" }), ["3", "1", "2"]);
  assert.deepEqual(search({ sort: "trusted" }), ["1", "3", "2"]);
  assert.deepEqual(search({ q: "nothingmatches" }), []);
  assert.ok(trustScore(badge(10, 95, 120_000)) > trustScore(badge(2, 60, 3_600_000)));
});

/* --------------------------------------------------- server-side wiring */

const owner = sessionOf(ownerAcct);
const vendor = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });

test("server search: owners never see their own listing, sellers see theirs marked, searches become anonymous signals", () => {
  const db = fresh();
  ops.createAccount(db, vendor, { org: "Me Vendor", contact: "M" }, NOW);
  const mine = (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Unique duplicates tool", description: "", category: "DATA_PROCESSING", price: 500, turnaroundHours: 6 }, NOW) as { ok: true; data: Service }).data;
  const asOwner = ops.searchMarket(db, { address: vendor.address, role: "owner" }, { q: "duplicates" }, NOW);
  assert.ok(!asOwner.results.some((r) => r.service.id === mine.id), "own listing hidden when browsing as an owner");
  const asVendor = ops.searchMarket(db, vendor, { q: "duplicates" }, NOW);
  assert.ok(asVendor.results.find((r) => r.service.id === mine.id)?.mine, "own listing is marked for the seller");
  const sig = db.signals.filter((s) => s.type === "search");
  assert.equal(sig.length, 2);
  assert.ok(sig.every((s) => s.query === "duplicates" && !("user" in s) && !("owner" in s) && !("address" in s)));
  const before = db.signals.length;
  ops.searchMarket(db, vendor, { q: "a" }, NOW);
  ops.searchMarket(db, vendor, { q: "" }, NOW);
  assert.equal(db.signals.length, before, "one-letter and empty searches are not recorded");
  const odd = ops.searchMarket(db, vendor, { q: "x".repeat(500), min: -5, max: "abc", maxHours: 1e12, sort: "drop table" }, NOW).params;
  assert.equal(odd.q.length, 80);
  assert.equal(odd.min, undefined);
  assert.equal(odd.max, undefined);
  assert.equal(odd.sort, "relevance");
  assert.ok((odd.maxHours ?? 0) <= 1_000_000);
});

test("insights for a brand-new seller with nothing listed still work", () => {
  const db = fresh();
  ops.createAccount(db, vendor, { org: "New Co", contact: "N", category: "DATA_PROCESSING" }, NOW);
  const r = ops.marketInsights(db, vendor, undefined, NOW);
  assert.equal(r.focus, "DATA_PROCESSING");
  assert.ok(r.digest.length >= 1 && r.digest.length <= 5);
  assert.deepEqual(r.mine, []);
  assert.equal(r.youVsMarket.yours, null);
  assert.deepEqual(r.trending, [], "no data means no invented trends");
  assert.equal(ops.marketInsights(db, vendor, "NOT_A_CATEGORY", NOW).focus, "DATA_PROCESSING");
});

test("real purchases feed the market, and nothing else does", async () => {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Buyer", contact: "B" }, NOW);
  ops.createAccount(db, vendor, { org: "Seller", contact: "S", category: "DATA_PROCESSING" }, NOW);
  const agent = await addSigned(db, ownerAcct, { task: "x", category: "DATA_PROCESSING", budget: 9000, parentId: null, ttlHours: 24 }, NOW);
  const s = (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title: "Tidy", description: "", category: "DATA_PROCESSING", price: 400, turnaroundHours: 24 }, NOW) as { ok: true; data: Service }).data;
  const o = (ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: s.id, amount: 450, task: "t", criteria: { format: "csv", minChars: 10 } }, NOW) as { ok: true; data: { id: string } }).data;
  assert.equal(db.signals.filter((x) => x.type === "demand").length, 1);
  assert.deepEqual(db.signals[0], { at: NOW, type: "demand", category: "DATA_PROCESSING", amount: 450, format: "csv", minChars: 10 });
  ops.actOnOrder(db, owner, o.id, "fund", {}, NOW + 1); ops.actOnOrder(db, vendor, o.id, "accept", {}, NOW + 2);
  ops.actOnOrder(db, vendor, o.id, "submit", { text: "id,a\n1,2\n" }, NOW + 3); ops.actOnOrder(db, owner, o.id, "release", {}, NOW + 4);
  const paid = db.signals.filter((x) => x.type === "paid");
  assert.equal(paid.length, 1);
  assert.equal(paid[0].amount, 450);
  assert.ok(!JSON.stringify(db.signals).includes(owner.address), "no owner address anywhere in signals");
});
