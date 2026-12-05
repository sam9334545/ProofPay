import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { ANCHOR_RPC, encodeAnchor } from "@/lib/anchor";
import { relayAnchorLog, resolveContracts } from "@/lib/contract-relay";

/**
 * The relayer pays gas for anchors with a testnet-only key kept on the server (ANCHOR_PRIVATE_KEY in .env.local).
 * Prefers AnchorLog.anchor when AnchorLog is deployed; otherwise sends a 72-byte PPA1 calldata transaction.
 * Without the key, anchoring is simply off.
 */

function rpc() {
  const cfg = resolveContracts();
  return process.env.ANCHOR_RPC_URL || cfg.rpcUrl || ANCHOR_RPC;
}

function account() {
  const k = process.env.ANCHOR_PRIVATE_KEY;
  if (!k || !/^0x[0-9a-fA-F]{64}$/.test(k)) return null;
  return privateKeyToAccount(k as Hex);
}

export async function relayerStatus(): Promise<{ enabled: boolean; address?: string; balanceEth?: string; funded?: boolean; network?: string; anchorLog?: string | null }> {
  const a = account();
  const cfg = resolveContracts();
  if (!a) return { enabled: false, network: cfg.network, anchorLog: cfg.AnchorLog ?? null };
  try {
    const wei = await createPublicClient({ chain: baseSepolia, transport: http(rpc()) }).getBalance({ address: a.address });
    return {
      enabled: true,
      address: a.address,
      balanceEth: (Number(wei) / 1e18).toFixed(5),
      funded: wei > BigInt(0),
      network: cfg.network,
      anchorLog: cfg.AnchorLog ?? null,
    };
  } catch {
    return { enabled: true, address: a.address, network: cfg.network, anchorLog: cfg.AnchorLog ?? null };
  }
}

export async function sendAnchor(
  orderId: string,
  headHash: string,
  count: number
): Promise<{ tx: string; block?: number; method: "calldata" | "anchor-log"; network: "base-sepolia" | "local-evm" }> {
  const a = account();
  if (!a) throw new Error("Anchoring is not switched on for this server.");
  const cfg = resolveContracts();
  const network: "base-sepolia" | "local-evm" = cfg.network === "local-evm" ? "local-evm" : "base-sepolia";

  // Prefer AnchorLog contract event/storage when deployed.
  if (cfg.AnchorLog && cfg.network !== "unconfigured") {
    const logged = await relayAnchorLog(orderId, headHash, count);
    if (logged.ok) return { tx: logged.tx, block: logged.block, method: "anchor-log", network };
  }

  const transport = http(rpc(), { timeout: 15_000 });
  const wallet = createWalletClient({ account: a, chain: baseSepolia, transport });
  const tx = await wallet.sendTransaction({ to: a.address, value: BigInt(0), data: encodeAnchor(orderId, headHash, count) });
  try {
    const receipt = await createPublicClient({ chain: baseSepolia, transport }).waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { tx, block: Number(receipt.blockNumber), method: "calldata", network };
  } catch {
    return { tx, method: "calldata", network };
  }
}
