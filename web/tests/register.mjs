import { register } from "node:module";

// Provide safe non-production test defaults for unit suites unless a test explicitly overrides them.
process.env.AGENT_KEY_SECRET ??= "proofpay-unit-test-only-agent-vault-secret-32chars";
process.env.GUARDIAN_PRIVATE_KEY ??= "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba";
process.env.ANCHOR_PRIVATE_KEY ??= "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6";

// Lets tests import app code that uses the "@/" alias and extensionless paths.
register("./alias-hooks.mjs", import.meta.url);
