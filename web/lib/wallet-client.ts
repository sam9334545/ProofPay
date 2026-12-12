import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { forWallet, toViem, type AnyTypedData } from "@/lib/capsule";

/**
 * Browser-side wallets. Two kinds sign through the same code:
 *  - MetaMask (the real thing, on the user's request), and
 *  - a "demo wallet": a TEST-ONLY key kept in this browser so people can try ProofPay without MetaMask.
 */

export type Eip1193 = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  providers?: Eip1193[];
};
declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

/**
 * Finds MetaMask by its reverse-DNS id (EIP-6963), which lookalike wallets can't claim.
 * Falls back to window.ethereum when the wallet doesn't announce itself.
 */
export function findMetaMask(): Promise<Eip1193 | undefined> {
  return new Promise((resolve) => {
    let found: Eip1193 | undefined;
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as CustomEvent<{ info: { rdns: string }; provider: Eip1193 }>).detail;
      if (info.rdns === "io.metamask" || info.rdns === "io.metamask.flask") found = provider;
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      const legacy = window.ethereum;
      resolve(found ?? legacy?.providers?.find((p) => p.isMetaMask) ?? legacy);
    }, 250);
  });
}

const BASE_SEPOLIA = "0x14a34"; // chain 84532, the testnet ProofPay is limited to

export async function switchToBaseSepolia(eth: Eip1193) {
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_SEPOLIA }] });
  } catch (err) {
    // 4902: the wallet doesn't know the network yet, so offer to add it. MetaMask often nests that code.
    const e = err as { code?: number; data?: { originalError?: { code?: number } } };
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902 && e.code !== -32603) throw err;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: BASE_SEPOLIA,
          chainName: "Base Sepolia",
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia.base.org"],
          blockExplorerUrls: ["https://sepolia.basescan.org"],
        },
      ],
    });
  }
}

const DEMO_KEY = "pp_demo_wallet_key_v1";

/** The demo wallet kept in this browser. Pass create=true to make one the first time. */
export function demoAccount(create = false) {
  try {
    let key = localStorage.getItem(DEMO_KEY);
    if (!key && create) {
      key = generatePrivateKey();
      localStorage.setItem(DEMO_KEY, key);
    }
    return key && /^0x[0-9a-fA-F]{64}$/.test(key) ? privateKeyToAccount(key as `0x${string}`) : null;
  } catch {
    return null;
  }
}

/** The wallet of the ID and password account signed in on this browser. Kept apart from the demo wallet. */
const LOGIN_KEY = "pp_login_wallet_key_v1";

export function setLoginKey(key: string | null) {
  try {
    if (key) localStorage.setItem(LOGIN_KEY, key);
    else localStorage.removeItem(LOGIN_KEY);
  } catch {
    /* private window: the sign-in simply will not be remembered */
  }
}

export function loginAccount() {
  try {
    const key = localStorage.getItem(LOGIN_KEY);
    return key && /^0x[0-9a-fA-F]{64}$/.test(key) ? privateKeyToAccount(key as `0x${string}`) : null;
  } catch {
    return null;
  }
}

export function forgetDemoWallet() {
  try {
    localStorage.removeItem(DEMO_KEY);
  } catch {
    /* nothing to forget */
  }
}

export type Signer = {
  kind: "demo" | "metamask";
  address: string;
  signTypedData: (td: AnyTypedData) => Promise<string>;
  sendTx?: (tx: { to: Hex; data: Hex; rpcUrl?: string }) => Promise<{ hash: string; blockNumber?: number }>;
};

/** The wallet that controls `address` in this browser, or null if it is not here (for example a different device). */
export async function signerFor(address: string): Promise<Signer | null> {
  const demo = [loginAccount(), demoAccount()].find((a) => a && a.address.toLowerCase() === address.toLowerCase());
  if (demo) {
    return {
      kind: "demo",
      address,
      signTypedData: (td) => demo.signTypedData(toViem(td) as Parameters<typeof demo.signTypedData>[0]),
      sendTx: async ({ to, data, rpcUrl }) => {
        const transport = http(rpcUrl || "https://sepolia.base.org", { timeout: 15_000 });
        const wallet = createWalletClient({ account: demo, chain: baseSepolia, transport });
        const pub = createPublicClient({ chain: baseSepolia, transport });
        const hash = await wallet.sendTransaction({ to, data, value: BigInt(0) });
        const r = await pub.waitForTransactionReceipt({ hash, timeout: 20_000 }).catch(() => null);
        return { hash, ...(r ? { blockNumber: Number(r.blockNumber) } : {}) };
      },
    };
  }
  const eth = await findMetaMask();
  if (!eth) return null;
  return {
    kind: "metamask",
    address,
    signTypedData: (td) => eth.request({ method: "eth_signTypedData_v4", params: [address, JSON.stringify(forWallet(td))] }) as Promise<string>,
    sendTx: async ({ to, data }) => {
      await switchToBaseSepolia(eth);
      const hash = (await eth.request({ method: "eth_sendTransaction", params: [{ from: address, to, data, value: "0x0" }] })) as string;
      return { hash };
    },
  };
}
