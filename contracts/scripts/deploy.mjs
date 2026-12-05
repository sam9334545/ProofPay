// Deploys the four contracts to Base Sepolia and wires them together. NOT RUN YET: it needs a funded testnet key.
//   DEPLOYER_PRIVATE_KEY=0x... node scripts/deploy.mjs
// Writes deployments/base-sepolia.json. Use a throwaway testnet key only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = process.env.DEPLOYER_PRIVATE_KEY;
if (!/^0x[0-9a-fA-F]{64}$/.test(key ?? "")) throw new Error("Set DEPLOYER_PRIVATE_KEY (a funded Base Sepolia test key).");
const art = (n) => JSON.parse(readFileSync(join(root, "build", `${n}.json`), "utf8"));
const account = privateKeyToAccount(key);
const transport = http(process.env.RPC_URL || "https://sepolia.base.org");
const pub = createPublicClient({ chain: baseSepolia, transport });
const wallet = createWalletClient({ account, chain: baseSepolia, transport });

async function deploy(name, args = []) {
  const a = art(name);
  const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${name} -> ${r.contractAddress}`);
  return { address: r.contractAddress, abi: a.abi, tx: hash };
}

const usd = await deploy("DemoUSD");
const reg = await deploy("MissionRegistry");
const esc = await deploy("ProofPayEscrow", [usd.address, reg.address]);
const log = await deploy("AnchorLog");
const wire = await wallet.writeContract({ address: reg.address, abi: reg.abi, functionName: "setEscrow", args: [esc.address] });
await pub.waitForTransactionReceipt({ hash: wire });
console.log("registry wired to escrow");

mkdirSync(join(root, "deployments"), { recursive: true });
const out = { chainId: baseSepolia.id, deployer: account.address, at: new Date().toISOString(), DemoUSD: usd.address, MissionRegistry: reg.address, ProofPayEscrow: esc.address, AnchorLog: log.address };
writeFileSync(join(root, "deployments", "base-sepolia.json"), JSON.stringify(out, null, 2));
console.log("saved deployments/base-sepolia.json");
