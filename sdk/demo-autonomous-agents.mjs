#!/usr/bin/env node
/**
 * Standalone external agent-to-agent demonstration using ProofPayAgentClient (zero UI clicks).
 *
 * Env:
 *   PROOFPAY_URL=http://localhost:3000
 *   BUYER_AGENT_KEY=pp_agt_...
 *   SELLER_AGENT_KEY=pp_vnd_...
 */
import { ProofPayAgentClient } from "./proofpay-agent.mjs";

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
await seller.sellerActOnOrder(orderId, { action: "accept" });
console.log("3. Seller Agent accepted order", orderId);

await seller.sellerActOnOrder(orderId, {
  action: "submit",
  name: "autonomous-delivery.csv",
  text: "id,email,status\n1,user1@example.com,verified\n2,user2@example.com,verified\n",
});
console.log("4. Seller Agent delivered verified output for", orderId);

const settled = await buyer.verifyAndSettle(orderId);
console.log("5. Buyer Agent autonomously verified deliverable & settled:", settled.action, "| Order status:", settled.order.status);
