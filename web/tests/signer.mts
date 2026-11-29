// Tiny signing helper for the Python e2e scripts (Python has no Ethereum signing library here).
// Usage: node tests/signer.mts new | message <privateKey> <text> | typed <privateKey> <typedDataJson>
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { recoverSigner, toViem, type WireTypedData } from "../lib/capsule.ts";

const [cmd, key, payload] = process.argv.slice(2);
if (cmd === "new") {
  const pk = generatePrivateKey();
  console.log(JSON.stringify({ privateKey: pk, address: privateKeyToAccount(pk).address.toLowerCase() }));
} else if (cmd === "message") {
  console.log(await privateKeyToAccount(key as `0x${string}`).signMessage({ message: payload }));
} else if (cmd === "typed") {
  console.log(await privateKeyToAccount(key as `0x${string}`).signTypedData(toViem(JSON.parse(payload) as WireTypedData)));
} else if (cmd === "recover") {
  // recover <typedDataJson> <signature>  ->  the address that signed it (or "none")
  console.log((await recoverSigner(JSON.parse(key) as WireTypedData, payload)) ?? "none");
} else {
  console.error("unknown command");
  process.exit(2);
}
