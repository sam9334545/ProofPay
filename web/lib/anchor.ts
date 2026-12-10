import { decodeFunctionData, keccak256, stringToHex, type Hex } from "viem";
import { CONTRACT_ABIS } from "./contract-abis.ts";

/**
 * On-chain anchors. An anchor is a transaction on Base Sepolia (or local EVM) carrying three facts:
 * which order, the fingerprint of its newest entry, and how many entries there were.
 * Supports both 72-byte calldata ("PPA1...") and AnchorLog.anchor(orderKey, head, count).
 * Nothing private goes on-chain: no names, no task text, no amounts.
 */

export const ANCHOR_CHAIN_ID = 84532;
export const ANCHOR_RPC = "https://sepolia.base.org";
export const EXPLORER = "https://sepolia.basescan.org";
/** ASCII "PPA1": ProofPay anchor, format version 1. */
export const MAGIC = "0x50504131";

export type Anchor = {
  tx: string;
  block?: number;
  headHash: string;
  count: number;
  at: number;
  chainId: number;
  milestone?: string;
  method?: "calldata" | "anchor-log";
  network?: "base-sepolia" | "local-evm";
};
export type Decoded = { orderKey: string; headHash: string; count: number };

/** Short stable id for an order that does not reveal it. */
export const orderKey = (orderId: string): Hex => keccak256(stringToHex(orderId));

const HEX64 = /^[0-9a-f]{64}$/;

/** 4 bytes magic + 32 order key + 32 head hash + 4 count = 72 bytes. */
export function encodeAnchor(orderId: string, headHash: string, count: number): Hex {
  if (!HEX64.test(headHash)) throw new Error("head hash must be 64 hex characters");
  if (!Number.isInteger(count) || count < 1 || count > 0xffffffff) throw new Error("count out of range");
  return `${MAGIC}${orderKey(orderId).slice(2)}${headHash}${count.toString(16).padStart(8, "0")}` as Hex;
}

export function decodeAnchor(data: string): Decoded | null {
  if (typeof data !== "string" || !/^0x[0-9a-fA-F]+$/.test(data)) return null;
  const h = data.toLowerCase();
  if (h.length === 2 + 72 * 2 && h.startsWith(MAGIC)) {
    const body = h.slice(2 + 8);
    return { orderKey: `0x${body.slice(0, 64)}`, headHash: body.slice(64, 128), count: parseInt(body.slice(128, 136), 16) };
  }
  // Also decode AnchorLog.anchor(bytes32 orderKey, bytes32 head, uint32 count) calldata cleanly.
  try {
    const decoded = decodeFunctionData({ abi: CONTRACT_ABIS.AnchorLog, data: data as Hex });
    if (decoded.functionName === "anchor" && decoded.args?.length === 3) {
      const [key, head, count] = decoded.args as [Hex, Hex, number];
      return { orderKey: key.toLowerCase(), headHash: head.toLowerCase().replace(/^0x/, ""), count: Number(count) };
    }
  } catch {
    /* not AnchorLog calldata */
  }
  return null;
}

export type AnchorCheck = { ok: boolean; reason: string; block?: number };

/** Compares what a transaction really carries with what the record claims. */
export function matchAnchor(tx: { input?: string; blockNumber?: string | null } | null, expect: { orderId: string; headHash: string; count: number }): AnchorCheck {
  if (!tx) return { ok: false, reason: "The chain has no transaction with that id." };
  if (!tx.blockNumber) return { ok: false, reason: "The transaction is not in a block yet." };
  const d = decodeAnchor(tx.input ?? "");
  if (!d) return { ok: false, reason: "That transaction does not carry a ProofPay anchor." };
  const block = parseInt(tx.blockNumber, 16);
  if (d.orderKey !== orderKey(expect.orderId)) return { ok: false, reason: "The anchor is for a different order.", block };
  if (d.headHash !== expect.headHash || d.count !== expect.count) return { ok: false, reason: "The record does not match what was written on-chain. It was changed after anchoring.", block };
  return { ok: true, reason: "The on-chain anchor matches this record.", block };
}

/** Reads a transaction straight from a public node. Used by the verify page, so it does not depend on our server. */
export async function fetchTx(tx: string, rpc = ANCHOR_RPC): Promise<{ input?: string; blockNumber?: string | null } | null> {
  const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [tx] }) });
  if (!r.ok) throw new Error(`RPC answered ${r.status}`);
  const j = (await r.json()) as { result?: { input?: string; blockNumber?: string | null } | null };
  return j.result ?? null;
}

export const txUrl = (tx: string) => `${EXPLORER}/tx/${tx}`;
