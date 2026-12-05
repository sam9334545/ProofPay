// A tiny in-process EVM so the contracts can be tested without Foundry, Hardhat or a node.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Block } from "@ethereumjs/block";
import { Common, Hardfork } from "@ethereumjs/common";
import { Address } from "@ethereumjs/util";
import { VM } from "@ethereumjs/vm";
import { decodeErrorResult, decodeFunctionResult, encodeDeployData, encodeFunctionData, hexToBytes, bytesToHex } from "viem";

const here = dirname(fileURLToPath(import.meta.url));
export const artifact = (name) => JSON.parse(readFileSync(join(here, "..", "build", `${name}.json`), "utf8"));

export const CHAIN_ID = 84532;

export async function makeChain(startTime = 1_800_000_000) {
  const common = Common.custom({ chainId: CHAIN_ID }, { baseChain: "mainnet", hardfork: Hardfork.Shanghai });
  const vm = await VM.create({ common });
  const chain = { vm, common, time: startTime, abis: [] };
  return chain;
}

const blockAt = (chain) => Block.fromBlockData({ header: { number: 1n, timestamp: BigInt(chain.time), gasLimit: 30_000_000n } }, { common: chain.common });

export async function deploy(chain, from, name, args = []) {
  const a = artifact(name);
  chain.abis.push(...a.abi);
  const data = encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args });
  const r = await chain.vm.evm.runCall({ caller: Address.fromString(from), data: hexToBytes(data), gasLimit: 20_000_000n, block: blockAt(chain) });
  if (r.execResult.exceptionError) throw new Error(`deploy ${name} failed: ${r.execResult.exceptionError.error}`);
  return { address: r.createdAddress.toString(), abi: a.abi };
}

/** Calls a function. Returns { ok: true, value } or { ok: false, error: "ErrorName", args }. State is kept when ok. */
export async function send(chain, from, contract, fn, args = []) {
  const data = encodeFunctionData({ abi: contract.abi, functionName: fn, args });
  const r = await chain.vm.evm.runCall({ caller: Address.fromString(from), to: Address.fromString(contract.address), data: hexToBytes(data), gasLimit: 20_000_000n, block: blockAt(chain) });
  if (r.execResult.exceptionError) {
    const raw = bytesToHex(r.execResult.returnValue);
    if (raw === "0x") return { ok: false, error: "revert (no data)", args: [] };
    try {
      const d = decodeErrorResult({ abi: chain.abis, data: raw });
      return { ok: false, error: d.errorName, args: d.args ?? [] };
    } catch {
      return { ok: false, error: `revert ${raw.slice(0, 10)}`, args: [] };
    }
  }
  const out = r.execResult.returnValue;
  let value;
  try {
    value = out.length ? decodeFunctionResult({ abi: contract.abi, functionName: fn, data: bytesToHex(out) }) : undefined;
  } catch {
    value = undefined;
  }
  return { ok: true, value };
}
export const read = send;
