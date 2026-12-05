// Compiles every contract in src/ with solc-js and writes ABI + bytecode to build/. No Foundry needed.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const solc = require("solc");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sources = Object.fromEntries(readdirSync(join(root, "src")).filter((f) => f.endsWith(".sol")).map((f) => [`src/${f}`, { content: readFileSync(join(root, "src", f), "utf8") }]));
const input = {
  language: "Solidity",
  sources,
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const problems = (out.errors ?? []).filter((e) => e.severity === "error");
for (const e of out.errors ?? []) console.log(`${e.severity}: ${e.formattedMessage.trim()}`);
if (problems.length) process.exit(1);
mkdirSync(join(root, "build"), { recursive: true });
for (const [file, contracts] of Object.entries(out.contracts)) {
  for (const [name, c] of Object.entries(contracts)) {
    writeFileSync(join(root, "build", `${name}.json`), JSON.stringify({ abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` }));
    console.log(`compiled ${file}:${name} (${c.evm.bytecode.object.length / 2} bytes)`);
  }
}
