#!/usr/bin/env node
/**
 * ProofPay MCP Server (Model Context Protocol JSON-RPC 2.0 over stdio).
 *
 * Lets Claude Desktop, Cursor, Antigravity, or any MCP-compatible AI agent discover services,
 * verify counterparty reputation, negotiate prices, propose/fund escrows within signed limits,
 * and verify/settle deliveries autonomously via ProofPay.
 *
 * Usage:
 *   PROOFPAY_URL=http://localhost:3000 PROOFPAY_AGENT_KEY=pp_agt_... node sdk/proofpay-mcp-server.mjs
 */

import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { ProofPayAgentClient } from "./proofpay-agent.mjs";

export const MCP_TOOLS = [
  {
    name: "proofpay_get_mandate",
    description: "Inspect this AI agent's signed EIP-712 Mission Capsule limits, remaining budget, per-tx cap, approval mode, and wallet address.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "proofpay_discover_services",
    description: "Discover active marketplace services matching a query or category, including Black Box reputation and whether each listing fits this agent's signed mandate.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "Search keywords (e.g. 'data cleaning', 'csv', 'research')" },
        category: { type: "string", description: "Canonical category ID (DATA_PROCESSING, RESEARCH, DESIGN, MARKETING, ENGINEERING, LANGUAGE, ENTERTAINMENT, GENERAL)" },
        max: { type: "number", description: "Maximum price in DemoINR" },
        sort: { type: "string", enum: ["relevance", "price_asc", "price_desc", "fastest", "trusted"] },
      },
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_check_reputation",
    description: "Verify a service provider's contextual per-category Black Box reputation before proposing payment.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Vendor wallet address (0x...)" },
        category: { type: "string", description: "Optional category filter" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_negotiate",
    description: "Run multi-round reverse-auction shortlist negotiation with matching providers under a ceiling price.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "Description of the job" },
        ceiling: { type: "number", description: "Maximum budget ceiling in DemoINR" },
        maxRounds: { type: "number", description: "Max bargaining rounds (1-5)" },
      },
      required: ["task", "ceiling"],
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_buy_service",
    description: "Propose a service purchase (signed PurchaseIntent + Guardian check) and lock escrow automatically if the agent is autonomous and Guardian APPROVEs.",
    inputSchema: {
      type: "object",
      properties: {
        serviceId: { type: "string", description: "Target listing ID (sv_...)" },
        amount: { type: "number", description: "Purchase amount in DemoINR" },
        task: { type: "string", description: "Task instructions for the provider" },
        negotiationId: { type: "string", description: "Optional agreed negotiation ID (ng_...)" },
        autoFund: { type: "boolean", description: "Lock funds into escrow automatically if autonomous & approved (default true)" },
      },
      required: ["serviceId", "amount", "task"],
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_run_autonomous",
    description: "Execute the complete autonomous agent loop (Mandate -> Discover -> Verify Reputation -> Negotiate -> Propose -> Guardian -> Fund Escrow & Anchor) for a goal.",
    inputSchema: {
      type: "object",
      properties: {
        goal: { type: "string", description: "Natural-language mission goal for this autonomous cycle" },
        maxPrice: { type: "number", description: "Optional max price ceiling" },
        autoFund: { type: "boolean", description: "Auto-fund when autonomous & APPROVE (default true)" },
        dryRun: { type: "boolean", description: "Evaluate selection without creating an order (default false)" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_list_orders",
    description: "List all orders created by this agent along with status, deliverable checks, and on-chain anchors.",
    inputSchema: {
      type: "object",
      properties: { orderId: { type: "string", description: "Optional specific order ID filter" } },
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_verify_and_settle",
    description: "Inspect delivered work checks on a SUBMITTED order and autonomously release escrow payout if checks pass (or escalate to Dispute Court if checks fail).",
    inputSchema: {
      type: "object",
      properties: { orderId: { type: "string", description: "Order ID to inspect and settle" } },
      required: ["orderId"],
      additionalProperties: false,
    },
  },
  {
    name: "proofpay_share_dataset",
    description: "Share a field-minimized dataset payload (strictly projected to fieldsAllowed columns) with a vendor for processing.",
    inputSchema: {
      type: "object",
      properties: {
        vendor: { type: "string", description: "Target vendor wallet address (0x...)" },
        orderId: { type: "string", description: "Optional order ID to link in the hash-chained audit trail" },
        title: { type: "string", description: "Dataset title" },
        fieldsAllowed: { type: "array", items: { type: "string" }, description: "Whitelist of column/field names exposed to the vendor" },
        content: { type: "string", description: "Raw CSV/JSON payload (filtered strictly to fieldsAllowed)" },
      },
      required: ["vendor", "title", "fieldsAllowed"],
      additionalProperties: false,
    },
  },
];

export async function handleMcpRequest(msg, client) {
  if (!msg || typeof msg !== "object") return null;
  const { id, method, params } = msg;

  // Notifications without an id do not expect a JSON-RPC reply.
  if (id === undefined || id === null) return null;

  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "proofpay-mcp-server", version: "1.0.0" },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    }

    if (method === "tools/call") {
      const name = params?.name;
      const args = (params?.arguments && typeof params.arguments === "object" ? params.arguments : {}) ?? {};
      let result;
      switch (name) {
        case "proofpay_get_mandate":
          result = await client.me();
          break;
        case "proofpay_discover_services":
          result = await client.discover(args);
          break;
        case "proofpay_check_reputation":
          result = await client.checkReputation(args);
          break;
        case "proofpay_negotiate":
          result = await client.negotiate(args);
          break;
        case "proofpay_buy_service":
          result = await client.buy(args);
          break;
        case "proofpay_run_autonomous":
          result = await client.runAutonomous(args);
          break;
        case "proofpay_list_orders":
          result = await client.orders(args.orderId);
          break;
        case "proofpay_verify_and_settle":
          result = await client.verifyAndSettle(args.orderId);
          break;
        case "proofpay_share_dataset":
          result = await client.shareDataset(args);
          break;
        default:
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unknown ProofPay MCP tool: ${String(name)}` },
          };
      }
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
      };
    }

    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported method: ${String(method)}` } };
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }) }],
      },
    };
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const apiKey = process.env.PROOFPAY_AGENT_KEY || "";
  const baseUrl = process.env.PROOFPAY_URL || "http://localhost:3000";
  if (!apiKey) {
    process.stderr.write("PROOFPAY_AGENT_KEY environment variable is required.\n");
    process.exit(1);
  }
  const client = new ProofPayAgentClient({ baseUrl, apiKey });
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const reply = await handleMcpRequest(msg, client);
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (e) {
      process.stderr.write(`Invalid JSON-RPC input: ${e instanceof Error ? e.message : String(e)}\n`);
    }
  });
}
