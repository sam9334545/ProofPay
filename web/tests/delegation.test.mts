import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanUpload, jobNeedsFile, parseJobBudget, shareOut, splitJob } from "../lib/agent-orchestrator.ts";
import { remaining } from "../lib/agents.ts";
import type { Service } from "../lib/market.ts";
import type { Db } from "../lib/market-store.ts";
import * as ops from "../lib/market-ops.ts";
import { addSigned, ownerAcct, sessionOf } from "./helpers.mts";

const T0 = 1_700_000_000_000;
const owner = sessionOf(ownerAcct);
const vendor = { address: "0xvendor000000000000000000000000000000001", role: "vendor" as const };
const draft = { task: "Clean the Q3 customer file", category: "DATA_PROCESSING" as const, budget: 5000, parentId: null, ttlHours: 48 };

function world() {
  const db: Db = { version: 1, accounts: [], agents: [], services: [], orders: [], events: [], ledger: null, signals: [], negotiations: [] };
  ops.createAccount(db, owner, { org: "Acme", contact: "A" }, T0);
  ops.createAccount(db, vendor, { org: "Vee", contact: "V", category: "DATA_PROCESSING" }, T0);
  const svc = (title: string, price: number) => (ops.saveService(db, db.accounts.find((a) => a.address === vendor.address)!, { title, description: "Dedupe and tidy a spreadsheet", category: "DATA_PROCESSING", price, turnaroundHours: 24 }, T0) as { ok: true; data: Service }).data;
  return { db, svc };
}

test("the job text gives the amount to spend and the separate parts", () => {
  assert.deepEqual(parseJobBudget("I need data cleaning for 1000 rupees").amount, 1000);
  assert.equal(parseJobBudget("clean my data, budget is 5,000").amount, 5000);
  assert.equal(parseJobBudget("clean my data under ₹1,200").amount, 1200);
  assert.equal(parseJobBudget("clean my data").amount, null);
  assert.ok(!/1000/.test(parseJobBudget("data cleaning for 1000 rupees").text));
  assert.deepEqual(splitJob("clean the customer data and remove duplicates, then check the emails"), ["clean the customer data", "remove duplicates", "check the emails"]);
  assert.equal(splitJob("clean data").length, 1);
  assert.ok(splitJob("a b c d e f; g h i j; k l m n; o p q r").length <= 3, "never more than three helpers");
  assert.equal(shareOut(1000, 2), 500, "a named amount is shared equally in full");
  assert.equal(shareOut(1000, 2, 0.1), 450, "with no amount named a tenth is kept back");
  assert.equal(shareOut(0, 2), 0);
});

test("a signed agent hires a helper by itself, and the helper's limits are smaller and verifiable", async () => {
  const { db } = world();
  const parent = await addSigned(db, ownerAcct, draft, T0);
  const hired = await ops.delegateHelper(db, owner.address, parent.id, { task: "Dedupe rows", budget: 900, perTxCap: 900 }, T0 + 1);
  assert.ok(hired.ok, hired.ok ? "" : hired.error);
  const h = db.agents.find((a) => a.id === hired.data.id)!;
  assert.equal(h.parentId, parent.id);
  assert.equal(h.via, "delegated");
  assert.equal(h.capsule?.delegatedBy, db.agents.find((a) => a.id === parent.id)!.agentWallet?.toLowerCase());
  assert.equal(h.capsule?.parentHash, db.agents.find((a) => a.id === parent.id)!.capsule?.hash, "chained to the owner-signed parent");
  assert.equal(remaining(db.agents, db.agents.find((a) => a.id === parent.id)!), 4100, "the parent's free budget went down by what it gave");
});

test("a helper can never get more than its parent has, and an unsigned or unregistered parent cannot hire", async () => {
  const { db } = world();
  const parent = await addSigned(db, ownerAcct, draft, T0);
  const tooMuch = await ops.delegateHelper(db, owner.address, parent.id, { task: "Big job", budget: 6000 }, T0 + 1);
  assert.equal(tooMuch.ok, false, "more than the parent has is refused");
  assert.equal(db.agents.length, 1, "and nothing was left behind");

  const unsigned = ops.addAgent(db, owner.address, { ...draft, budget: 1000 }, "manual", T0);
  assert.ok(unsigned.ok);
  assert.equal((await ops.delegateHelper(db, owner.address, unsigned.data.id, { task: "x job", budget: 100 }, T0 + 1)).ok, false, "unsigned parent");

  const noReg = ops.addAgent(db, owner.address, { ...draft, budget: 1000 }, "manual", T0);
  assert.ok(noReg.ok);
  const req = ops.signingRequest(db, owner, noReg.data.id, T0);
  assert.ok(req.ok);
  const { toViem } = await import("../lib/capsule.ts");
  const sig = await ownerAcct.signTypedData(toViem(req.data.typedData as never) as never);
  assert.ok((await ops.submitSignature(db, owner, noReg.data.id, sig, T0)).ok);
  const r = await ops.delegateHelper(db, owner.address, noReg.data.id, { task: "y job", budget: 100 }, T0 + 1);
  assert.equal(r.ok, false, "a parent whose wallet the owner never registered cannot sign for helpers");
});

test("a helper is held to its own small budget by the Guardian, and a forged delegation is refused", async () => {
  const { db, svc } = world();
  const big = svc("Full cleaning", 800);
  const parent = await addSigned(db, ownerAcct, draft, T0);
  const hired = await ops.delegateHelper(db, owner.address, parent.id, { task: "Dedupe rows", budget: 500, perTxCap: 500 }, T0 + 1);
  assert.ok(hired.ok);
  const over = ops.proposeOrder(db, owner, { agentId: hired.data.id, serviceId: big.id, amount: 800, task: "Dedupe rows" }, T0 + 2);
  assert.ok(over.ok);
  assert.equal(over.data.status, "BLOCKED", "800 is more than the helper's 500, so it is blocked");

  const cheap = svc("Small cleaning", 400);
  const fine = ops.proposeOrder(db, owner, { agentId: hired.data.id, serviceId: cheap.id, amount: 400, task: "Dedupe rows" }, T0 + 3);
  assert.ok(fine.ok);
  assert.notEqual(fine.data.status, "BLOCKED", "inside its budget it goes ahead");

  const h = db.agents.find((a) => a.id === hired.data.id)!;
  h.capsule!.delegatedBy = "0x000000000000000000000000000000000000dEaD";
  const forged = ops.proposeOrder(db, owner, { agentId: hired.data.id, serviceId: cheap.id, amount: 100, task: "Dedupe rows" }, T0 + 4);
  assert.ok(forged.ok);
  assert.equal(forged.data.status, "BLOCKED", "a changed signer is caught on the next purchase");
});

test("revoking the parent revokes the helpers it hired", async () => {
  const { db } = world();
  const parent = await addSigned(db, ownerAcct, draft, T0);
  const hired = await ops.delegateHelper(db, owner.address, parent.id, { task: "Dedupe rows", budget: 500 }, T0 + 1);
  assert.ok(hired.ok);
  assert.ok(ops.revokeAgent(db, owner.address, parent.id, T0 + 2).ok);
  assert.equal(db.agents.find((a) => a.id === hired.data.id)!.status, "revoked");
});

test("the agent asks for a file when the job needs one, and only plain text files up to 100 KB are accepted", () => {
  assert.equal(jobNeedsFile("I need data cleaning for 1000 rupees"), true);
  assert.equal(jobNeedsFile("edit my video"), false);
  const good = cleanUpload({ name: "../etc/passwd.csv", text: "id,name\n1,Al\n" });
  assert.ok(good.ok);
  assert.ok(!/[\\/]/.test(good.name), "a path in the file name is flattened");
  assert.equal(cleanUpload({ name: "a.csv", text: "   " }).ok, false, "empty");
  assert.equal(cleanUpload({ name: "a.bin", text: "a\u0000b" }).ok, false, "binary");
  assert.equal(cleanUpload({ name: "a.csv", text: "x".repeat(100_001) }).ok, false, "too big");
  assert.equal(cleanUpload({ name: "a.csv", text: "x".repeat(100_000) }).ok, true, "exactly 100 KB is fine");
});
