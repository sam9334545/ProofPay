// Local EVM JSON-RPC node (chainId 84532) backed by @ethereumjs/vm for verifiable local contract execution.
// Run: node scripts/local-rpc.mjs   (default port 8545)
// Pre-deploys DemoUSD, AgentRegistry, MissionRegistry, ProofPayEscrow, AnchorLog and saves deployments/local-evm.json.
import http from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Block } from "@ethereumjs/block";
import { Common, Hardfork } from "@ethereumjs/common";
import { TransactionFactory } from "@ethereumjs/tx";
import { Account, Address, bytesToHex, hexToBytes } from "@ethereumjs/util";
import { VM } from "@ethereumjs/vm";
import { encodeDeployData, encodeFunctionData, keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.LOCAL_RPC_PORT || 8545);
const CHAIN_ID = 84532;
const DEPLOYER_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // hardhat #0 test-only
const OWNER_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"; // hardhat #1 test-only
const VENDOR_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"; // hardhat #2 test-only
const RELAYER_PK = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"; // hardhat #3 relayer test-only
const GUARDIAN_PK = "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"; // hardhat #5 dedicated Guardian signer test-only

const art = (n) => JSON.parse(readFileSync(join(root, "build", `${n}.json`), "utf8"));
const common = Common.custom({ chainId: CHAIN_ID }, { baseChain: "mainnet", hardfork: Hardfork.Shanghai });
const vm = await VM.create({ common });

let blockNumber = 1n;
let txIndex = 0;
const txs = new Map();
const receipts = new Map();
const nonces = new Map();
const logsAll = [];

async function fundEth(addr, eth = 1000n) {
  const a = Address.fromString(addr);
  const cur = (await vm.stateManager.getAccount(a)) ?? new Account();
  cur.balance = cur.balance + eth * 10n ** 18n;
  await vm.stateManager.putAccount(a, cur);
}

for (const pk of [DEPLOYER_PK, OWNER_PK, VENDOR_PK, RELAYER_PK]) {
  await fundEth(privateKeyToAccount(pk).address);
}

const nextNonce = (addr) => {
  const k = addr.toLowerCase();
  const n = nonces.get(k) ?? 0n;
  nonces.set(k, n + 1n);
  return n;
};

const currentBlock = () =>
  Block.fromBlockData(
    { header: { number: blockNumber, timestamp: BigInt(Math.floor(Date.now() / 1000)), gasLimit: 30_000_000n, baseFeePerGas: 1_000_000n } },
    { common }
  );

async function execLocal(from, to, data, value = 0n) {
  const block = currentBlock();
  const res = await vm.evm.runCall({
    caller: Address.fromString(from),
    to: to ? Address.fromString(to) : undefined,
    data: hexToBytes(data),
    value,
    gasLimit: 20_000_000n,
    block,
  });
  if (res.execResult.exceptionError) {
    const raw = bytesToHex(res.execResult.returnValue);
    throw new Error(`EVM error ${res.execResult.exceptionError.error}: ${raw}`);
  }
  blockNumber += 1n;
  const hash = keccak256(`0x${blockNumber.toString(16).padStart(64, "0")}`);
  return {
    hash,
    contractAddress: res.createdAddress ? res.createdAddress.toString() : null,
    returnValue: bytesToHex(res.execResult.returnValue),
  };
}

const deployer = privateKeyToAccount(DEPLOYER_PK).address;
const relayerAddress = privateKeyToAccount(RELAYER_PK).address;
const guardianSigner = privateKeyToAccount(GUARDIAN_PK).address;

async function deployLocal(name, args = []) {
  const a = art(name);
  const data = encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args });
  const r = await execLocal(deployer, null, data);
  return { address: r.contractAddress, abi: a.abi, hash: r.hash };
}

const usd = await deployLocal("DemoUSD");
const agentReg = await deployLocal("AgentRegistry");
const reg = await deployLocal("MissionRegistry", [agentReg.address]);
const esc = await deployLocal("ProofPayEscrow", [usd.address, reg.address, agentReg.address, guardianSigner]);
const log = await deployLocal("AnchorLog");
const rep = await deployLocal("ReputationRegistry");
await execLocal(deployer, reg.address, encodeFunctionData({ abi: reg.abi, functionName: "setEscrow", args: [esc.address] }));
await execLocal(deployer, esc.address, encodeFunctionData({ abi: esc.abi, functionName: "setReputationRegistry", args: [rep.address] }));

const deployment = {
  chainId: CHAIN_ID,
  network: "local-evm",
  rpcUrl: `http://127.0.0.1:${PORT}`,
  deployer,
  guardianSigner,
  relayerAddress,
  at: new Date().toISOString(),
  DemoUSD: usd.address,
  AgentRegistry: agentReg.address,
  MissionRegistry: reg.address,
  ProofPayEscrow: esc.address,
  AnchorLog: log.address,
  ReputationRegistry: rep.address,
};
mkdirSync(join(root, "deployments"), { recursive: true });
writeFileSync(join(root, "deployments", "local-evm.json"), JSON.stringify(deployment, null, 2));

const hexQty = (n) => `0x${BigInt(n).toString(16)}`;

async function handleRpc(method, params = []) {
  switch (method) {
    case "eth_chainId":
      return hexQty(CHAIN_ID);
    case "net_version":
      return String(CHAIN_ID);
    case "eth_blockNumber":
      return hexQty(blockNumber);
    case "eth_gasPrice":
    case "eth_maxPriorityFeePerGas":
      return "0x3b9aca00";
    case "eth_feeHistory":
      return { baseFeePerGas: ["0x3b9aca00", "0x3b9aca00"], gasUsedRatio: [0.1], oldestBlock: hexQty(blockNumber), reward: [["0x3b9aca00"]] };
    case "eth_getBalance": {
      const acct = await vm.stateManager.getAccount(Address.fromString(params[0]));
      return hexQty(acct?.balance ?? 0n);
    }
    case "eth_getTransactionCount": {
      const k = String(params[0]).toLowerCase();
      return hexQty(nonces.get(k) ?? 0n);
    }
    case "eth_getCode": {
      const code = await vm.stateManager.getCode(Address.fromString(params[0]));
      return bytesToHex(code);
    }
    case "eth_estimateGas":
      return hexQty(1_500_000n);
    case "eth_call": {
      const call = params[0] ?? {};
      const from = call.from || deployer;
      const res = await vm.evm.runCall({
        caller: Address.fromString(from),
        to: call.to ? Address.fromString(call.to) : undefined,
        data: hexToBytes(call.data || "0x"),
        value: call.value ? BigInt(call.value) : 0n,
        gasLimit: 20_000_000n,
        block: currentBlock(),
      });
      if (res.execResult.exceptionError) {
        const raw = bytesToHex(res.execResult.returnValue);
        throw Object.assign(new Error("execution reverted"), { code: 3, data: raw });
      }
      return bytesToHex(res.execResult.returnValue);
    }
    case "eth_sendRawTransaction": {
      const rawBytes = hexToBytes(params[0]);
      const tx = TransactionFactory.fromSerializedData(rawBytes, { common });
      const fromAddr = tx.getSenderAddress().toString();
      // Auto-fund test wallets with gas ETH on first tx so browser demo wallets never block on gas.
      const existingAcct = await vm.stateManager.getAccount(Address.fromString(fromAddr));
      if (!existingAcct || existingAcct.balance < 10n ** 17n) await fundEth(fromAddr, 100n);

      const block = currentBlock();
      const res = await vm.evm.runCall({
        caller: Address.fromString(fromAddr),
        to: tx.to,
        data: tx.data,
        value: tx.value,
        gasLimit: tx.gasLimit || 20_000_000n,
        block,
      });
      const txHash = bytesToHex(tx.hash());
      const blkNum = blockNumber;
      blockNumber += 1n;
      nonces.set(fromAddr.toLowerCase(), (nonces.get(fromAddr.toLowerCase()) ?? 0n) + 1n);

      const status = res.execResult.exceptionError ? "0x0" : "0x1";
      const logs = (res.execResult.logs ?? []).map((l, idx) => {
        const entry = {
          address: bytesToHex(l[0]),
          topics: l[1].map((t) => bytesToHex(t)),
          data: bytesToHex(l[2]),
          blockNumber: hexQty(blkNum),
          transactionHash: txHash,
          transactionIndex: hexQty(txIndex),
          blockHash: keccak256(`0x${blkNum.toString(16).padStart(64, "0")}`),
          logIndex: hexQty(idx),
          removed: false,
        };
        logsAll.push(entry);
        return entry;
      });
      const txObj = {
        hash: txHash,
        from: fromAddr,
        to: tx.to ? tx.to.toString() : null,
        input: bytesToHex(tx.data),
        value: hexQty(tx.value),
        nonce: hexQty(tx.nonce),
        blockNumber: hexQty(blkNum),
        blockHash: keccak256(`0x${blkNum.toString(16).padStart(64, "0")}`),
        transactionIndex: hexQty(txIndex),
      };
      const receiptObj = {
        transactionHash: txHash,
        transactionIndex: hexQty(txIndex),
        blockHash: txObj.blockHash,
        blockNumber: hexQty(blkNum),
        from: fromAddr,
        to: tx.to ? tx.to.toString() : null,
        cumulativeGasUsed: hexQty(res.execResult.executionGasUsed),
        gasUsed: hexQty(res.execResult.executionGasUsed),
        contractAddress: res.createdAddress ? res.createdAddress.toString() : null,
        logs,
        status,
      };
      txIndex += 1;
      txs.set(txHash.toLowerCase(), txObj);
      receipts.set(txHash.toLowerCase(), receiptObj);
      if (res.execResult.exceptionError) {
        const raw = bytesToHex(res.execResult.returnValue);
        throw Object.assign(new Error("execution reverted"), { code: 3, data: raw });
      }
      return txHash;
    }
    case "eth_getTransactionByHash":
      return txs.get(String(params[0]).toLowerCase()) ?? null;
    case "eth_getTransactionReceipt":
      return receipts.get(String(params[0]).toLowerCase()) ?? null;
    case "eth_getBlockByNumber":
      return {
        number: hexQty(blockNumber),
        hash: keccak256(`0x${blockNumber.toString(16).padStart(64, "0")}`),
        timestamp: hexQty(Math.floor(Date.now() / 1000)),
        baseFeePerGas: "0x3b9aca00",
        transactions: [],
      };
    case "eth_getLogs": {
      const f = params[0] ?? {};
      return logsAll.filter((l) => {
        if (f.address && l.address.toLowerCase() !== String(f.address).toLowerCase()) return false;
        if (f.topics?.[0] && l.topics[0]?.toLowerCase() !== String(f.topics[0]).toLowerCase()) return false;
        return true;
      });
    }
    case "evm_fund": {
      await fundEth(String(params[0]), BigInt(params[1] ?? 100));
      return true;
    }
    default:
      throw Object.assign(new Error(`Method not supported: ${method}`), { code: -32601 });
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  let body;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    res.writeHead(400, { "content-type": "application/json" });
    return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
  }
  const one = async (item) => {
    try {
      const result = await handleRpc(item.method, item.params);
      return { jsonrpc: "2.0", id: item.id ?? null, result };
    } catch (e) {
      return { jsonrpc: "2.0", id: item.id ?? null, error: { code: e.code ?? -32000, message: e.message ?? "error", ...(e.data ? { data: e.data } : {}) } };
    }
  };
  const out = Array.isArray(body) ? await Promise.all(body.map(one)) : await one(body);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(out));
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`ProofPay Local EVM JSON-RPC listening on http://127.0.0.1:${PORT} (chainId ${CHAIN_ID})`);
  console.log(JSON.stringify(deployment, null, 2));
});
