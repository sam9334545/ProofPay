import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { ANCHOR_RPC, encodeAnchor } from "@/lib/anchor";

/**
 * The relayer pays gas for anchors with a testnet-only key kept on the server (ANCHOR_PRIVATE_KEY in .env.local).
 * It sends a zero-value transaction to itself. Without the key, anchoring is simply off.
 */

const rpc = () => process.env.ANCHOR_RPC_URL || ANCHOR_RPC;

function account() {
  const k = process.env.ANCHOR_PRIVATE_KEY;
  if (!k || !/^0x[0-9a-fA-F]{64}$/.test(k)) return null;
  return privateKeyToAccount(k as Hex);
}

export async function relayerStatus(): Promise<{ enabled: boolean; address?: string; balanceEth?: string; funded?: boolean }> {
  const a = account();
  if (!a) return { enabled: false };
  try {
    const wei = await createPublicClient({ chain: baseSepolia, transport: http(rpc()) }).getBalance({ address: a.address });
    return { enabled: true, address: a.address, balanceEth: (Number(wei) / 1e18).toFixed(5), funded: wei > BigInt(0) };
  } catch {
    return { enabled: true, address: a.address };
  }
}

export async function sendAnchor(orderId: string, headHash: string, count: number): Promise<{ tx: string; block?: number }> {
  const a = account();
  if (!a) throw new Error("Anchoring is not switched on for this server.");
  const transport = http(rpc(), { timeout: 15_000 });
  const wallet = createWalletClient({ account: a, chain: baseSepolia, transport });
  const tx = await wallet.sendTransaction({ to: a.address, value: BigInt(0), data: encodeAnchor(orderId, headHash, count) });
  try {
    const receipt = await createPublicClient({ chain: baseSepolia, transport }).waitForTransactionReceipt({ hash: tx, timeout: 20_000 });
    return { tx, block: Number(receipt.blockNumber) };
  } catch {
    return { tx };
  }
}
