// Spawns local-rpc.mjs on an ephemeral port and runs real JSON-RPC transactions across all 5 contracts
// using the exact web/lib/capsule.ts, web/lib/intents.ts, and web/lib/contracts.ts code.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { CONTRACT_ABIS } from "../../web/lib/contract-abis.ts";
import { missionTupleFromTypedData, toViem, typedDataFor } from "../../web/lib/capsule.ts";
import { decodeContractError } from "../../web/lib/contracts.ts";
import { guardianAttestationTypedData, intentStructHash, purchaseIntentTypedData, registerAgentTypedData } from "../../web/lib/intents.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 18545;
const RPC = `http://127.0.0.1:${PORT}`;
const OWNER_KEY = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const VENDOR_KEY = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const AGENT_KEY = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a");
const RELAYER_KEY = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");
const GUARDIAN_KEY = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba");

const proc = spawn("node", [join(root, "scripts", "local-rpc.mjs")], {
  env: { ...process.env, LOCAL_RPC_PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }) });
      if (r.ok) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("local-rpc did not start");
}

try {
  await waitReady();
  const dep = JSON.parse(readFileSync(join(root, "deployments", "local-evm.json"), "utf8"));
  const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
  const ownerWallet = createWalletClient({ account: OWNER_KEY, chain: baseSepolia, transport: http(RPC) });
  const vendorWallet = createWalletClient({ account: VENDOR_KEY, chain: baseSepolia, transport: http(RPC) });
  const relayerWallet = createWalletClient({ account: RELAYER_KEY, chain: baseSepolia, transport: http(RPC) });

  // 1. DemoUSD faucet + approve
  const txFaucet = await ownerWallet.writeContract({ address: dep.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "faucet", args: [] });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txFaucet })).status, "success");
  const txApprove = await ownerWallet.writeContract({ address: dep.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "approve", args: [dep.ProofPayEscrow, 2n ** 200n] });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txApprove })).status, "success");

  // 2. Register agent wallet in AgentRegistry
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const regTd = registerAgentTypedData({ owner: OWNER_KEY.address, agentId: "ag_local_1", agentWallet: AGENT_KEY.address, nonce: "1", deadlineSec: deadline, verifyingContract: dep.AgentRegistry });
  const ownerRegSig = await OWNER_KEY.signTypedData(toViem(regTd));
  const agentRegSig = await AGENT_KEY.signTypedData(toViem(regTd));
  const txReg = await relayerWallet.writeContract({
    address: dep.AgentRegistry,
    abi: CONTRACT_ABIS.AgentRegistry,
    functionName: "registerAgent",
    args: [OWNER_KEY.address, "ag_local_1", AGENT_KEY.address, 1n, BigInt(deadline), ownerRegSig, agentRegSig],
  });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txReg })).status, "success");

  // 3. Create EIP-712 v2 MissionCapsule in MissionRegistry
  const capTd = typedDataFor(
    {
      owner: OWNER_KEY.address,
      id: "ag_local_1",
      name: "Agent A",
      task: "Clean CSV data",
      category: "DATA_PROCESSING",
      budget: 5000,
      expiresAt: Date.now() + 86_400_000,
      parentHash: null,
      agentWallet: AGENT_KEY.address,
      policy: { perTxCap: 2000, reviewAbove: 1500, vendors: [VENDOR_KEY.address] },
      verifyingContract: dep.MissionRegistry,
      version: "2",
    },
    "42"
  );
  const capSig = await OWNER_KEY.signTypedData(toViem(capTd));
  const txMission = await relayerWallet.writeContract({
    address: dep.MissionRegistry,
    abi: CONTRACT_ABIS.MissionRegistry,
    functionName: "createMission",
    args: [missionTupleFromTypedData(capTd), capSig],
  });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txMission })).status, "success");
  const missionId = capTd.message.capsuleHash;

  // 4. Real EVM revert check: over perTxCap (2500 > 2000)
  let revertName = "";
  try {
    await pub.simulateContract({
      account: OWNER_KEY.address,
      address: dep.ProofPayEscrow,
      abi: CONTRACT_ABIS.ProofPayEscrow,
      functionName: "createEscrow",
      args: [missionId, VENDOR_KEY.address, 250_000n, keccak256(stringToHex("DATA_PROCESSING")), keccak256(stringToHex("too big")), BigInt(deadline)],
    });
  } catch (e) {
    revertName = decodeContractError(e).name;
  }
  assert.equal(revertName, "OverPerTxCap", "real EVM reverted with OverPerTxCap");

  // 5. Agent-signed PurchaseIntent + Guardian Attestation -> createEscrowWithIntent -> submit -> release
  const intentTd = purchaseIntentTypedData({
    missionId,
    agentWallet: AGENT_KEY.address,
    vendor: VENDOR_KEY.address,
    amountCents: 140_000n,
    category: "DATA_PROCESSING",
    task: "Clean Q3 CSV",
    nonce: "9",
    deadlineSec: deadline,
    verifyingContract: dep.ProofPayEscrow,
  });
  const agentSig = await AGENT_KEY.signTypedData(toViem(intentTd));
  const attTd = guardianAttestationTypedData({
    intentHash: intentStructHash(intentTd.message),
    missionId,
    decision: "APPROVE",
    validUntilSec: deadline,
    guardianNonce: "77",
    verifyingContract: dep.ProofPayEscrow,
  });
  const guardianSig = await GUARDIAN_KEY.signTypedData(toViem(attTd));

  const txEscrow = await relayerWallet.writeContract({
    address: dep.ProofPayEscrow,
    abi: CONTRACT_ABIS.ProofPayEscrow,
    functionName: "createEscrowWithIntent",
    args: [
      { ...intentTd.message, amountCents: 140_000n, nonce: 9n, deadline: BigInt(deadline) },
      agentSig,
      { ...attTd.message, validUntil: BigInt(deadline), guardianNonce: 77n },
      guardianSig,
      BigInt(deadline),
    ],
  });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txEscrow })).status, "success");

  const txSubmit = await vendorWallet.writeContract({
    address: dep.ProofPayEscrow,
    abi: CONTRACT_ABIS.ProofPayEscrow,
    functionName: "submit",
    args: [1n, keccak256(stringToHex("csv"))],
  });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txSubmit })).status, "success");

  const txRel = await ownerWallet.writeContract({ address: dep.ProofPayEscrow, abi: CONTRACT_ABIS.ProofPayEscrow, functionName: "release", args: [1n] });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txRel })).status, "success");

  const venBal = await pub.readContract({ address: dep.DemoUSD, abi: CONTRACT_ABIS.DemoUSD, functionName: "balanceOf", args: [VENDOR_KEY.address] });
  assert.equal(venBal, 1_400_000_000n);

  // 6. AnchorLog.anchor on-chain
  const txAnc = await relayerWallet.writeContract({
    address: dep.AnchorLog,
    abi: CONTRACT_ABIS.AnchorLog,
    functionName: "anchor",
    args: [keccak256(stringToHex("or_local_1")), keccak256(stringToHex("head")), 5],
  });
  assert.equal((await pub.waitForTransactionReceipt({ hash: txAnc })).status, "success");

  console.log("LOCAL EVM JSON-RPC END-TO-END VERIFICATION PASSED");
} finally {
  proc.kill();
}
