import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeCategory, allocated } from "../lib/agents.ts";
import { activateOwnerKillSwitch, computeImmuneSystem, createDatasetShare, listOwnerOrVendorDatasets, replayTimeMachine, resumeOwnerKillSwitch, revokeDatasetShare } from "../lib/advanced-features.ts";
import { capsuleToW3CVC } from "../lib/capsule.ts";
import { computeContextualReputation } from "../lib/reputation.ts";
import type { Service } from "../lib/market.ts";
import { guardianCheck } from "../lib/market.ts";
import * as ops from "../lib/market-ops.ts";
import type { Db } from "../lib/market-store.ts";
import { applyScopeDriftAdvisory } from "../lib/scope-drift-ai.ts";
import { parseLocal } from "../lib/voice-parse.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendorAddr = "0xvendor000000000000000000000000000000001";
const vendor = { address: vendorAddr, role: "vendor" as const };
const fresh = (): Db => ({ version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] });

async function setupScenario() {
  const db = fresh();
  ops.createAccount(db, owner, { org: "Acme", contact: "Ann" }, T0);
  ops.createAccount(db, vendor, { org: "CleanCo", contact: "Vic", category: "DATA_PROCESSING" }, T0);
  const svc = (ops.saveService(db, db.accounts.find((a) => a.address === vendorAddr)!, { title: "CSV Clean", description: "Clean data", category: "DATA_PROCESSING", price: 500, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  const agent = await addSigned(db, ownerAcct, { task: "clean data", category: "DATA_PROCESSING", budget: 2000, parentId: null, ttlHours: 48 }, T0);
  return { db, svc, agent };
}

test("AI scope-drift advisory can escalate APPROVE -> REVIEW/BLOCK, and NEVER overrides a deterministic BLOCK", () => {
  const blocked = { decision: "BLOCK" as const, checks: [{ id: "BUDGET_AVAILABLE", ok: false, label: "budget" }], reasons: ["Over budget"] };
  const afterLow = applyScopeDriftAdvisory(blocked, { drift: "low", why: "Looks fine", source: "openai" });
  assert.equal(afterLow.decision, "BLOCK", "AI cannot turn BLOCK into APPROVE");

  const approved = { decision: "APPROVE" as const, checks: [{ id: "BUDGET_AVAILABLE", ok: true, label: "budget" }], reasons: [] };
  const escalatedReview = applyScopeDriftAdvisory(approved, { drift: "medium", why: "Slightly ambiguous", source: "openai" });
  assert.equal(escalatedReview.decision, "REVIEW");
  assert.equal(escalatedReview.aiAdvisory?.escalatedFrom, "APPROVE");

  const escalatedBlock = applyScopeDriftAdvisory(approved, { drift: "high", why: "Unrelated task", source: "openai" });
  assert.equal(escalatedBlock.decision, "BLOCK");
  assert.equal(escalatedBlock.aiAdvisory?.escalatedFrom, "APPROVE");
});

test("Global kill switch revokes all active agents, blocks purchases, and preserves revocation after resume", async () => {
  const { db, svc, agent } = await setupScenario();
  const child = await addSigned(db, ownerAcct, { task: "sub clean", category: "DATA_PROCESSING", budget: 500, parentId: agent.id, ttlHours: 24 }, T0 + 100);
  const ks = activateOwnerKillSwitch(db, owner.address, "Emergency test", T0 + 500);
  assert.equal(ks.paused, true);
  assert.equal(ks.revokedCount, 2);

  const blocked = ops.proposeOrder(db, owner, { agentId: child.id, serviceId: svc.id, amount: 500, task: "t" }, T0 + 600);
  assert.ok(blocked.ok);
  assert.equal(blocked.data.status, "BLOCKED");
  assert.ok(blocked.data.verdict.checks.find((c) => c.id === "KILL_SWITCH_CLEAR" && !c.ok));

  const cantCreate = ops.addAgent(db, owner.address, { task: "new", category: "DATA_PROCESSING", budget: 100, parentId: null, ttlHours: 24 }, "manual", T0 + 700);
  assert.equal(cantCreate.ok, false);

  const resumed = resumeOwnerKillSwitch(db, owner.address, T0 + 800);
  assert.equal(resumed.paused, false);
  assert.equal(db.agents.find((a) => a.id === agent.id)?.status, "revoked", "revoked agents stay revoked after resume");
});

test("Time Machine replays actual historical state vs current state accurately", async () => {
  const { db, svc, agent } = await setupScenario();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 1500, task: "Clean Q1" }, T0 + 1000);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 2000).ok);

  // At T0 + 1500 (before funding at T0 + 2000), agent still had 2000 free -> 1000 purchase APPROVED.
  const hist = replayTimeMachine(db, owner.address, { atTime: T0 + 1500, agentId: agent.id, serviceId: svc.id, amount: 1000 }, T0 + 5000);
  assert.ok(hist.ok);
  assert.equal(hist.data.historicalState.leftAtTime, 2000);
  assert.equal(hist.data.historicalVerdict.decision, "APPROVE");
  // Now (after 1500 funded), only 500 left -> 1000 purchase BLOCKED.
  assert.equal(hist.data.currentState.leftNow, 500);
  assert.equal(hist.data.currentVerdict.decision, "BLOCK");
  assert.ok(hist.data.differences.some((d) => d.includes("APPROVE") && d.includes("BLOCK")));
});

test("Immune System detects repeated blocked attempts and reports SIMULATED blast radius", async () => {
  const { db, agent } = await setupScenario();
  const entVendor = { address: "0xvendor000000000000000000000000000000002", role: "vendor" as const };
  ops.createAccount(db, entVendor, { org: "StreamFlix", contact: "S", category: "ENTERTAINMENT" }, T0);
  const badSvc = (ops.saveService(db, db.accounts.find((a) => a.address === entVendor.address)!, { title: "Streaming", description: "Movies", category: "ENTERTAINMENT", price: 500, turnaroundHours: 1 }, T0) as { ok: true; data: Service }).data;

  ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: badSvc.id, amount: 500, task: "movies" }, T0 + 1000);
  ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: badSvc.id, amount: 500, task: "movies 2" }, T0 + 2000);

  const report = computeImmuneSystem(db, owner.address, T0 + 3000);
  assert.equal(report.simulated, true);
  assert.equal(report.label, "SIMULATED");
  assert.equal(report.totalBlockedAttempts, 2);
  assert.equal(report.alerts.length, 1);
  assert.ok(report.alerts[0].score >= 50);
});

test("Dataset sharing enforces explicit owner authorization and instant revocation", async () => {
  const { db, agent } = await setupScenario();
  const share = createDatasetShare(db, owner.address, { agentId: agent.id, vendor: vendorAddr, title: "Q3 Cohort", fieldsAllowed: ["id", "region"], content: "id,region\n1,KA" }, T0 + 100);
  assert.ok(share.ok);
  assert.equal(listOwnerOrVendorDatasets(db, vendorAddr, "vendor").length, 1);
  assert.equal(listOwnerOrVendorDatasets(db, "0xstranger", "vendor").length, 0);

  const rev = revokeDatasetShare(db, owner.address, share.data.id, T0 + 200);
  assert.ok(rev.ok);
  assert.equal(listOwnerOrVendorDatasets(db, vendorAddr, "vendor").length, 0);
});

test("Ask-the-Owner mode forces REVIEW without bypassing hard BLOCK checks", async () => {
  const { db, svc } = await setupScenario();
  const askAgent = await addSigned(db, ownerAcct, { task: "clean data", category: "DATA_PROCESSING", budget: 2000, parentId: null, ttlHours: 24, mode: "ask_owner" }, T0);
  const vOk = guardianCheck({ agent: askAgent, owner: owner.address, left: 2000, service: svc, amount: 500, now: T0 + 10 });
  assert.equal(vOk.decision, "REVIEW");
  const vBad = guardianCheck({ agent: askAgent, owner: owner.address, left: 2000, service: svc, amount: 9000, now: T0 + 10 });
  assert.equal(vBad.decision, "BLOCK");
});

test("Category normalization prevents inconsistent naming bypasses and voice parses mode/priority", () => {
  assert.equal(normalizeCategory("data processing"), "DATA_PROCESSING");
  assert.equal(normalizeCategory("data-processing"), "DATA_PROCESSING");
  assert.equal(normalizeCategory("Streaming"), "ENTERTAINMENT");
  assert.equal(normalizeCategory("unknown-cat"), null);

  const v = parseLocal("I need data cleaning, budget 5000, ask me first, quality matters");
  assert.equal(v.mode, "ask_owner");
  assert.equal(v.priority, "quality");
  assert.equal(v.budget, 5000);
});

test("Automatic milestone anchoring queues without duplicates", async () => {
  const { db, svc, agent } = await setupScenario();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean Q1" }, T0 + 1000);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 2000).ok);
  assert.equal(db.anchorJobs?.length, 1);
  // Queuing same headHash again does not duplicate
  ops.queueMilestoneAnchor(db, o.data, "ESCROW_FUNDED", T0 + 2001);
  assert.equal(db.anchorJobs?.length, 1);
});

test("Temporary agent suspend freezes spend without losing allocation, and resume restores it", async () => {
  const { db, svc, agent } = await setupScenario();
  const child = await addSigned(db, ownerAcct, { task: "sub clean", category: "DATA_PROCESSING", budget: 600, parentId: agent.id, ttlHours: 24 }, T0 + 100);

  assert.ok(ops.suspendOrResumeAgent(db, owner.address, agent.id, "suspend", "Investigating drift", T0 + 200).ok);
  assert.equal(allocated(db.agents, agent.id), 600, "suspended helper still holds parent allocation");

  const blocked = ops.proposeOrder(db, owner, { agentId: child.id, serviceId: svc.id, amount: 500, task: "Clean while parent paused" }, T0 + 300);
  assert.ok(blocked.ok && blocked.data.status === "BLOCKED");
  assert.match(blocked.data.verdict.reasons[0], /suspended/i);

  assert.ok(ops.suspendOrResumeAgent(db, owner.address, agent.id, "resume", undefined, T0 + 400).ok);
  const okOrder = ops.proposeOrder(db, owner, { agentId: child.id, serviceId: svc.id, amount: 500, task: "Clean after resume" }, T0 + 500);
  assert.ok(okOrder.ok && okOrder.data.status === "PROPOSED");
});

test("Negotiation Court disputes, vendor responds, and settles split payout updating agent spent balance", async () => {
  const { db, svc, agent } = await setupScenario();
  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean Q2 CSV" }, T0 + 100);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 200).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "accept", {}, T0 + 300).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "submit", { name: "out.txt", text: "partial rows delivered" }, T0 + 400).ok);

  const disp = ops.actOnOrder(db, owner, o.data.id, "dispute", { reason: "Only 70% of rows clean", vendorPct: 70 }, T0 + 500);
  assert.ok(disp.ok && disp.data.status === "DISPUTED" && disp.data.dispute?.stage === "RAISED");

  // Buyer cannot settle before vendor responds or deadline passes
  const premature = ops.actOnOrder(db, owner, o.data.id, "dispute_resolve", {}, T0 + 550);
  assert.equal(premature.ok, false);

  // Vendor proposes 70% as well -> mutual agreement
  const resp = ops.actOnOrder(db, vendor, o.data.id, "dispute_respond", { text: "Source CSV had corrupt lines; agreed 70/30", vendorPct: 70 }, T0 + 600);
  assert.ok(resp.ok && resp.data.dispute?.stage === "SELLER_RESPONDED");

  const settled = ops.actOnOrder(db, owner, o.data.id, "dispute_resolve", {}, T0 + 700);
  assert.ok(settled.ok && settled.data.status === "SPLIT_SETTLED");
  assert.equal(settled.data.dispute?.resolvedBy, "mutual");
  assert.equal(settled.data.dispute?.vendorPayout, 350);
  assert.equal(settled.data.dispute?.ownerRefund, 150);
  assert.equal(db.agents.find((a) => a.id === agent.id)?.spent, 350, "refunded 150 DemoUSD returns to agent budget");
  assert.ok(ops.verifyAll(db).ok, "hash chain remains intact after split settlement");
});

test("Contextual reputation computes cold start and real per-category outcomes", async () => {
  const { db, svc, agent } = await setupScenario();
  const cold = computeContextualReputation(db, owner.address);
  assert.equal(cold.agents[0].hasHistory, false);

  const o = ops.proposeOrder(db, owner, { agentId: agent.id, serviceId: svc.id, amount: 500, task: "Clean Q3 CSV" }, T0 + 100);
  assert.ok(o.ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "fund", {}, T0 + 200).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "accept", {}, T0 + 300).ok);
  assert.ok(ops.actOnOrder(db, vendor, o.data.id, "submit", { name: "q3.txt", text: "Clean output delivered" }, T0 + 400).ok);
  assert.ok(ops.actOnOrder(db, owner, o.data.id, "release", {}, T0 + 500).ok);

  const warm = computeContextualReputation(db, owner.address);
  assert.equal(warm.agents[0].hasHistory, true);
  assert.equal(warm.agents[0].totalSettledVolume, 500);
  assert.equal(warm.agents[0].categories[0].verifiedDeliveries, 1);
  assert.equal(warm.vendors[0].categories[0].verifiedDeliveries, 1);
});

test("W3C VC 2.0 export builds did:pkh envelope from signed EIP-712 v2 capsule", async () => {
  const { agent } = await setupScenario();
  assert.ok(agent.capsule);
  const vc = capsuleToW3CVC(agent.capsule);
  assert.equal(vc["@context"][0], "https://www.w3.org/ns/credentials/v2");
  assert.ok(vc.issuer.startsWith("did:pkh:eip155:84532:"));
  assert.equal(vc.proof.proofValue, agent.capsule.signature);
});
