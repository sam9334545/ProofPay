import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  getAgentTokenMeta,
  mintAgentToken,
  mintVendorToken,
  revokeAgentToken,
  revokeVendorToken,
  verifyAgentBearer,
  verifyVendorBearer,
} from "../lib/agent-auth.ts";
import { agentVerifyAndSettleOrder, executeAutonomousAgentRun } from "../lib/agent-runner.ts";
import { createDatasetShare, revokeDatasetShare } from "../lib/advanced-features.ts";
import * as ops from "../lib/market-ops.ts";
import { withDb } from "../lib/market-store.ts";
import { ProofPayAgentClient } from "../../sdk/proofpay-agent.mjs";
import { handleMcpRequest, MCP_TOOLS } from "../../sdk/proofpay-mcp-server.mjs";
import { cleanCsvContent, cleanJsonContent, processPendingOrdersOnce } from "../../sdk/seller-worker-agent.mjs";
import { addSigned, otherAcct, ownerAcct, sessionOf } from "./helpers.mts";

const TEST_DIR = mkdtempSync(path.join(tmpdir(), "pp-auto-agent-"));
process.env.MARKET_DATA_DIR = TEST_DIR;
process.env.DATABASE_URL = "";
process.env.AGENT_KEY_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.ANCHOR_PRIVATE_KEY = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6";
process.env.GUARDIAN_PRIVATE_KEY = "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba";
process.env.CONTRACT_RPC_URL = "http://127.0.0.1:1"; // off-chain / deterministic test speed

test.after(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
});

test("AGENT TOKENS: mints hashed pp_agt/pp_vnd tokens, blocks cross-role & tampered keys, revokes cleanly, never leaks in export", async () => {
  const now = Date.now();
  const ownerSession = sessionOf(ownerAcct, "owner");
  const vendorSession = sessionOf(otherAcct, "vendor");

  const result = await withDb(async (db, touch) => {
    ops.createAccount(db, ownerSession, { org: "AutoOwner Corp", contact: "ops@example.com" }, now);
    ops.createAccount(db, vendorSession, { org: "SellerBot Co", contact: "bot@example.com", category: "DATA_PROCESSING" }, now);

    const agent = await addSigned(
      db,
      ownerAcct,
      {
        name: "Auto Buyer 1",
        parentId: null,
        task: "Clean and deduplicate CSV customer tables",
        category: "DATA_PROCESSING",
        budget: 5000,
        ttlHours: 24,
        mode: "autonomous",
        policy: { perTxCap: 2500, reviewAbove: 2000 },
      },
      now
    );

    const minted = mintAgentToken(db, ownerSession.address, agent.id, "cli-agent", now);
    assert.equal(minted.ok, true);
    if (!minted.ok) throw new Error("mint failed");
    assert.ok(minted.data.token.startsWith("pp_agt_"));

    // Stored entry must NEVER contain raw token.
    const stored = db.agentTokens?.[agent.id];
    assert.ok(stored);
    assert.equal(JSON.stringify(stored).includes(minted.data.token), false);

    // Exports must NEVER contain raw tokens or token hashes.
    const exp = JSON.stringify(ops.exportData(db, ownerSession, now));
    assert.equal(exp.includes(minted.data.token), false);
    assert.equal(exp.includes(stored.tokenHash), false);

    // Valid token authenticates scoped agent.
    const verified = verifyAgentBearer(db, minted.data.token, now + 10);
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.agentId, agent.id);
      assert.equal(verified.owner, ownerSession.address);
    }

    // Tampered token & cross-role vendor check fail.
    assert.equal(verifyAgentBearer(db, `${minted.data.token}x`, now + 11).ok, false);
    assert.equal(verifyVendorBearer(db, minted.data.token, now + 11).ok, false);

    // Vendor token requires vendor role and rejects buyer role.
    assert.equal(mintVendorToken(db, ownerSession.address, "bad", now).ok, false);
    const vMinted = mintVendorToken(db, vendorSession.address, "seller-bot", now);
    assert.equal(vMinted.ok, true);
    if (!vMinted.ok) throw new Error("vendor mint failed");
    assert.ok(vMinted.data.token.startsWith("pp_vnd_"));
    assert.equal(verifyVendorBearer(db, vMinted.data.token, now + 12).ok, true);
    assert.equal(verifyAgentBearer(db, vMinted.data.token, now + 12).ok, false);

    // Revocation invalidates immediately.
    assert.equal(revokeAgentToken(db, ownerSession.address, agent.id, now + 20), true);
    assert.equal(verifyAgentBearer(db, minted.data.token, now + 21).ok, false);
    assert.equal(getAgentTokenMeta(db, ownerSession.address, agent.id).active, false);

    assert.equal(revokeVendorToken(db, vendorSession.address, now + 22), true);
    assert.equal(verifyVendorBearer(db, vMinted.data.token, now + 23).ok, false);

    touch();
    return agent.id;
  });

  assert.ok(result);
});

test("AUTONOMOUS AGENT LOOP: discovers, negotiates, signs intent, auto-funds APPROVE orders, enforces BLOCK on off-policy & REVIEW on ask_owner, and autonomously verifies/settles deliverables", async () => {
  const now = Date.now();
  const ownerSession = sessionOf(ownerAcct, "owner");
  const vendorSession = sessionOf(otherAcct, "vendor");

  const ids = await withDb(async (db, touch) => {
    const vAcc = ops.getAccount(db, vendorSession)!;

    // Seed agent-backed negotiable CSV listing & out-of-policy entertainment listing.
    const csvSvc = ops.saveService(
      db,
      vAcc,
      {
        title: "Clean and deduplicate CSV tables",
        description: "Deduplicates rows and formats verified customer CSV output",
        category: "DATA_PROCESSING",
        price: 1500,
        floorPrice: 1200,
        autoNegotiate: true,
        turnaroundHours: 12,
        agentBacked: true,
      },
      now
    );
    assert.equal(csvSvc.ok, true);

    const entSvc = ops.saveService(
      db,
      vAcc,
      {
        title: "4K streaming entertainment bundle",
        description: "Team entertainment subscription",
        category: "ENTERTAINMENT",
        price: 800,
        turnaroundHours: 1,
      },
      now
    );
    assert.equal(entSvc.ok, true);

    const autoAgent = await addSigned(
      db,
      ownerAcct,
      {
        name: "Autonomous Buyer",
        parentId: null,
        task: "Clean and deduplicate CSV customer files",
        category: "DATA_PROCESSING",
        budget: 5000,
        ttlHours: 24,
        mode: "autonomous",
        policy: { perTxCap: 2500, reviewAbove: 2000 },
      },
      now
    );

    const askAgent = await addSigned(
      db,
      ownerAcct,
      {
        name: "Ask-Owner Buyer",
        parentId: null,
        task: "Clean and deduplicate CSV files with human sign-off",
        category: "DATA_PROCESSING",
        budget: 5000,
        ttlHours: 24,
        mode: "ask_owner",
        policy: { perTxCap: 2500 },
      },
      now
    );

    touch();
    return { autoId: autoAgent.id, askId: askAgent.id };
  });

  // 1. In-policy autonomous loop: discovers -> negotiates (1500 -> 1200) -> signs PurchaseIntent -> Guardian APPROVE -> auto-funds PENDING.
  const goodRun = await executeAutonomousAgentRun(ids.autoId, ownerSession.address, {
    goal: "Clean and deduplicate CSV tables",
  });
  assert.equal(goodRun.outcome, "FUNDED_ON_CHAIN_READY");
  assert.ok(goodRun.order);
  assert.equal(goodRun.order.status, "PENDING");
  assert.ok(goodRun.negotiationId, "should negotiate automatically on negotiable service");
  assert.ok(goodRun.order.amount <= 1500 && goodRun.order.amount >= 1200);
  assert.ok(goodRun.order.intent?.signature, "agent PurchaseIntent must be signed");
  assert.ok(goodRun.order.attestation?.signature, "dedicated Guardian attestation must be attached");
  assert.ok(goodRun.steps.some((s) => s.step === "FUND" && s.status === "ok"));

  // 2. Prompt-injected / off-category request: Guardian deterministically BLOCKS it and moves zero funds.
  const blockedRun = await executeAutonomousAgentRun(ids.autoId, ownerSession.address, {
    goal: "4K streaming entertainment bundle",
  });
  assert.equal(blockedRun.outcome, "BLOCKED_BY_GUARDIAN");
  assert.equal(blockedRun.order?.status, "BLOCKED");
  assert.ok(blockedRun.steps.some((s) => s.step === "GUARDIAN" && s.status === "blocked"));

  // 3. ask_owner agent pauses at PROPOSED awaiting human confirmation.
  const askRun = await executeAutonomousAgentRun(ids.askId, ownerSession.address, {
    goal: "Clean and deduplicate CSV tables",
  });
  assert.equal(askRun.outcome, "AWAITING_OWNER_REVIEW");
  assert.equal(askRun.requiresOwnerConfirm, true);
  assert.equal(askRun.order?.status, "PROPOSED");

  // 4. Seller accepts & delivers valid CSV -> autonomous buyer verifies checks and releases payout automatically.
  const fundedOrderId = goodRun.order.id;
  await withDb((db, touch) => {
    assert.equal(ops.actOnOrder(db, vendorSession, fundedOrderId, "accept", {}, Date.now()).ok, true);
    assert.equal(
      ops.actOnOrder(
        db,
        vendorSession,
        fundedOrderId,
        "submit",
        { name: "cleaned.csv", text: "id,email\n1,a@example.com\n2,b@example.com\n" },
        Date.now()
      ).ok,
      true
    );
    touch();
  });

  // ask_owner agent cannot auto-settle.
  const askSettle = await agentVerifyAndSettleOrder(ids.askId, ownerSession.address, fundedOrderId);
  assert.equal(askSettle.ok, false);

  const autoSettle = await agentVerifyAndSettleOrder(ids.autoId, ownerSession.address, fundedOrderId);
  assert.equal(autoSettle.ok, true);
  if (autoSettle.ok) {
    assert.equal(autoSettle.action, "released");
    assert.equal(autoSettle.order.status, "RELEASED");
  }

  // 5. Failed deliverable checks (e.g. minChars 500, delivered 6 chars) -> autonomous agent disputes instead of paying!
  const badDelivRun = await executeAutonomousAgentRun(ids.autoId, ownerSession.address, {
    goal: "Clean and deduplicate CSV tables",
    criteria: { format: "csv", minChars: 500 },
  });
  assert.equal(badDelivRun.outcome, "FUNDED_ON_CHAIN_READY");
  const badOrderId = badDelivRun.order!.id;
  await withDb((db, touch) => {
    assert.equal(ops.actOnOrder(db, vendorSession, badOrderId, "accept", {}, Date.now()).ok, true);
    assert.equal(ops.actOnOrder(db, vendorSession, badOrderId, "submit", { name: "short.csv", text: "a,b\n1" }, Date.now()).ok, true);
    touch();
  });
  const disputeSettle = await agentVerifyAndSettleOrder(ids.autoId, ownerSession.address, badOrderId);
  assert.equal(disputeSettle.ok, true);
  if (disputeSettle.ok) {
    assert.equal(disputeSettle.action, "disputed");
    assert.equal(disputeSettle.order.status, "DISPUTED");
  }
});

test("SDK & MCP SERVER: handles initialize, tools/list, tools/call with Bearer auth, and rejects unknown tools", async () => {
  const calls: { url: string; auth: string | null; method: string }[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get("authorization"), method: init?.method || "GET" });
    return new Response(
      JSON.stringify({
        agentId: "ag_123",
        name: "MCP Buyer",
        remainingBudget: 4000,
        services: [{ service: { id: "sv_1", title: "CSV Clean" }, withinMandate: true }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  const client = new ProofPayAgentClient({ baseUrl: "http://127.0.0.1:3000", apiKey: "pp_agt_prefix_secretvalue123456", fetchImpl: fakeFetch });

  const init = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, client);
  assert.equal(init?.result?.serverInfo?.name, "proofpay-mcp-server");

  const listed = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, client);
  assert.equal(listed?.result?.tools?.length, MCP_TOOLS.length);

  const called = await handleMcpRequest(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "proofpay_discover_services", arguments: { q: "csv" } } },
    client
  );
  assert.ok(called?.result?.content?.[0]?.text.includes("CSV Clean"));
  assert.equal(calls[0]?.auth, "Bearer pp_agt_prefix_secretvalue123456");
  assert.ok(calls[0]?.url.includes("/api/agent/discover?q=csv"));

  const unknown = await handleMcpRequest(
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nonexistent_tool", arguments: {} } },
    client
  );
  assert.equal(unknown?.error?.code, -32601);
});

test("DATASET MINIMIZATION & SELLER WORKER: strips unallowed columns, wipes on revoke, and genuinely deduplicates/cleans CSV and JSON", async () => {
  const now = Date.now();
  const ownerSession = sessionOf(ownerAcct, "owner");
  const vendorSession = sessionOf(otherAcct, "vendor");

  await withDb((db, touch) => {
    const agent = db.agents.find((a) => a.owner === ownerSession.address && a.status === "active")!;
    const shareRes = createDatasetShare(
      db,
      ownerSession.address,
      {
        agentId: agent.id,
        vendor: vendorSession.address,
        title: "Customer Cleanup Job",
        fieldsAllowed: ["customer_id", "name", "email"],
        content: [
          "customer_id,name,email,ssn",
          "1, Alice  Smith ,ALICE@EXAMPLE.COM,123-45-6789",
          "1,Alice Smith,alice@example.com,123-45-6789",
          "2,Bob Rao,bob@example.com,987-65-4321",
        ].join("\n"),
      },
      now
    );
    assert.equal(shareRes.ok, true);
    if (!shareRes.ok) throw new Error("share failed");

    const scoped = shareRes.data.scopedPayload ?? "";
    assert.equal(scoped.includes("123-45-6789"), false, "sensitive unapproved `ssn` column must be stripped");
    assert.equal(scoped.includes("ssn"), false);

    // Run real CSV cleaning worker logic
    const cleaned = cleanCsvContent(scoped);
    assert.equal(cleaned.inputRows, 3);
    assert.equal(cleaned.outputRows, 2);
    assert.equal(cleaned.duplicatesRemoved, 1);
    assert.ok(cleaned.cleanedText.includes("1,Alice Smith,alice@example.com"));

    // JSON cleaner deduplication check
    const cleanedJson = cleanJsonContent(JSON.stringify([{ email: "A@B.COM" }, { email: "a@b.com" }]));
    assert.equal(cleanedJson.outputRows, 1);
    assert.equal(cleanedJson.duplicatesRemoved, 1);

    // Revoking clears scopedPayload immediately
    const rev = revokeDatasetShare(db, ownerSession.address, shareRes.data.id, now + 10);
    assert.equal(rev.ok, true);
    if (rev.ok) assert.equal(rev.data.scopedPayload, undefined);

    touch();
  });
});

test("seller worker cleans the file the buyer's agent attached to the order", async () => {
  const calls: { id: string; body: { action: string; name?: string; text?: string } }[] = [];
  const client = {
    sellerOrders: async () => ({
      orders: [{ id: "ord_1", status: "ACCEPTED", input: { name: "mine.csv", text: "id,email\n1, A@X.com \n1,a@x.com\n2,b@x.com\n" } }],
    }),
    sellerDatasets: async () => {
      throw new Error("must not look for a dataset when the buyer attached a file");
    },
    sellerActOnOrder: async (id: string, body: { action: string; name?: string; text?: string }) => {
      calls.push({ id, body });
      return { status: "DELIVERED" };
    },
  };
  const out = await processPendingOrdersOnce(client);
  assert.equal(out.length, 1);
  assert.equal(out[0].usedBuyerFile, true);
  assert.equal(out[0].duplicatesRemoved, 1);
  const sent = calls.find((c) => c.body.action === "submit");
  assert.ok(sent?.body.text?.includes("a@x.com") && !sent.body.text.includes("sample"), "the delivery is made from the buyer's rows");
});
