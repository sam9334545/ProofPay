import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * Exercises the real `pg` driver path (DATABASE_URL) over the PostgreSQL wire protocol.
 * A Postgres-compatible server is started in-process on a local port, because no Postgres binary is needed to run the tests.
 */
const PORT = 54329;
const db = new PGlite();
await db.waitReady;
const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1" });
await server.start();
process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;
const store = await import("../lib/market-store.ts");
const acct = (org: string) => ({ address: `0x${org}`, role: "owner" as const, org, contact: "c", createdAt: 1 });

test("the pg driver connects, creates the schema and reports postgres", async () => {
  assert.deepEqual(await store.storeHealth(), { ok: true, engine: "postgres" });
});

test("writes persist, rollbacks leave nothing, concurrent work is serialised (over the wire)", async () => {
  await store.withDb((d, touch) => { d.accounts.push(acct("one")); d.ledger = null; touch(); });
  store.dropCache();
  assert.deepEqual(await store.withDb((d) => d.accounts.map((a) => a.org)), ["one"]);
  await assert.rejects(store.withDb((d, touch) => { d.accounts.push(acct("two")); touch(); throw new Error("boom"); }), /boom/);
  await assert.rejects(store.withDb((d, touch) => { d.accounts.push(acct("dup")); d.accounts.push(acct("dup")); touch(); }), /duplicate/);
  store.dropCache();
  assert.deepEqual(await store.withDb((d) => d.accounts.map((a) => a.org)), ["one"]);
  await Promise.all(Array.from({ length: 15 }, (_, i) => store.withDb((d, touch) => { d.accounts.push(acct(`c${i}`)); touch(); })));
  store.dropCache();
  assert.equal(await store.withDb((d) => d.accounts.length), 16);
});

test.after(async () => {
  await server.stop();
  await db.close();
});
