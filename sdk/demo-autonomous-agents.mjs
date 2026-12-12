#!/usr/bin/env node
/**
 * Standalone two-agent A2A demonstration using ProofPayAgentClient + real CSV cleaning worker.
 *
 * Env:
 *   PROOFPAY_URL=http://localhost:3000
 *   BUYER_AGENT_KEY=pp_agt_...
 *   SELLER_AGENT_KEY=pp_vnd_...
 */
import { ProofPayAgentClient } from "./proofpay-agent.mjs";
import { processPendingOrdersOnce } from "./seller-worker-agent.mjs";

const baseUrl = process.env.PROOFPAY_URL || "http://localhost:3000";
const buyerKey = process.env.BUYER_AGENT_KEY;
const sellerKey = process.env.SELLER_AGENT_KEY;

if (!buyerKey || !sellerKey) {
  console.error("Set BUYER_AGENT_KEY=pp_agt_... and SELLER_AGENT_KEY=pp_vnd_...");
  process.exit(1);
}

const buyer = new ProofPayAgentClient({ baseUrl, apiKey: buyerKey });
const seller = new ProofPayAgentClient({ baseUrl, apiKey: sellerKey });

const mandate = await buyer.me();
console.log("1. Buyer Agent Mandate:", mandate.name, `(${mandate.remainingBudget} ${mandate.currency} remaining)`);

const run = await buyer.runAutonomous({ goal: process.env.GOAL || mandate.task });
console.log("2. Autonomous Run Outcome:", run.outcome, "| Reason:", run.decisionReason);
for (const step of run.steps) console.log(`   [${step.status}] ${step.step}: ${step.detail}`);

if (!run.order || run.order.status !== "PENDING") {
  console.log("No funded order awaiting seller fulfillment.");
  process.exit(0);
}

const orderId = run.order.id;

// Buyer agent shares messy CSV but strictly limits exposed columns (the sensitive `ssn` column is stripped server-side).
const shared = await buyer.shareDataset({
  vendor: run.selectedService.vendor,
  orderId,
  title: "Q4 Customer Export (Scoped)",
  fieldsAllowed: ["customer_id", "name", "email"],
  content: [
    "customer_id,name,email,ssn",
    "101, Alice  Smith ,ALICE@EXAMPLE.COM,999-11-0001",
    "101,Alice Smith,alice@example.com,999-11-0001",
    "102,Bob Rao,bob@example.com,999-22-0002",
  ].join("\n"),
});
console.log("3. Buyer shared field-minimized dataset:", shared.id, "| Stripped sensitive `ssn`? ", !shared.scopedPayload?.includes("999-11-0001"));

const deliveries = await processPendingOrdersOnce(seller);
console.log("4. Seller Worker Agent cleaned & delivered:", JSON.stringify(deliveries));

const settled = await buyer.verifyAndSettle(orderId);
console.log("5. Buyer Agent autonomously verified deliverable & settled:", settled.action, "| Order status:", settled.order.status);
