import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Agent, Category } from "@/lib/agents";
import type { LedgerHead } from "@/lib/hashchain-sync";
import type { Account, EventRec, Order, Service } from "@/lib/market";
import type { Negotiation } from "@/lib/negotiate";
import type { Login } from "@/lib/password-login";
import type { JobResult } from "@/lib/agent-orchestrator";
import { assertNoPlaintextAgentKeys, migratePlaintextAgentKeys, type StoredAgentKeyEntry } from "@/lib/key-vault";

/**
 * PostgreSQL store. No third-party backend service: set DATABASE_URL to your own Postgres and everything is kept there.
 * Without DATABASE_URL the app runs on an embedded Postgres (PGlite) kept in a local folder, so a laptop needs nothing installed.
 *
 * How it stays correct:
 *  - Every unit of work runs in one transaction that first takes an advisory lock, so two requests (or two servers) never interleave.
 *  - The data is read into the `Db` object the rules work on, the rules run, and only the rows that changed are written back,
 *    together with a version counter. A failed write rolls back completely.
 *  - A copy of the data is kept in memory and reused while the version in the database is unchanged.
 * Rows are JSONB documents, one table per kind, keyed by their natural id, so nothing is lost if a record gains a field.
 */

export type OwnedAgent = Agent & { owner: string };

/** One anonymous fact about the market: someone wanted something, a job got paid, or someone searched. No user ids, ever. */
export type Signal = {
  at: number;
  type: "demand" | "paid" | "search";
  category?: Category;
  amount?: number;
  format?: string;
  minChars?: number;
  vendor?: string;
  query?: string;
  /** Only ever set by older builds that invented data. New code never sets it. */
  demo?: boolean;
};

export type DatasetShare = {
  id: string;
  owner: string;
  orderId?: string;
  agentId: string;
  vendor: string;
  vendorName: string;
  title: string;
  description: string;
  sha256: string;
  sizeBytes: number;
  fieldsAllowed: string[];
  /** Field-minimized payload filtered strictly to fieldsAllowed (wiped on revocation). */
  scopedPayload?: string;
  status: "ACTIVE" | "REVOKED";
  sharedAt: number;
  revokedAt?: number;
};

export type JobRecord = { id: string; owner: string; at: number; budget: number; result: JobResult };

export type AnchorJob = {
  id: string;
  orderId: string;
  milestone: string;
  headHash: string;
  count: number;
  status: "PENDING" | "SENDING" | "VERIFIED" | "FAILED";
  claimToken?: string;
  sendingStartedAt?: number;
  attempts: number;
  lastError?: string;
  tx?: string;
  block?: number;
  createdAt: number;
  updatedAt: number;
};

export type KillSwitchState = {
  paused: boolean;
  at: number;
  reason?: string;
  onChainTx?: string;
  usedTxs?: string[];
};

export type StoredAgentToken = {
  agentId: string;
  owner: string;
  prefix: string;
  tokenHash: string;
  label?: string;
  createdAt: number;
  lastUsedAt?: number;
  revokedAt?: number;
};

export type StoredVendorToken = {
  vendor: string;
  prefix: string;
  tokenHash: string;
  label?: string;
  createdAt: number;
  lastUsedAt?: number;
  revokedAt?: number;
};

export type Db = {
  version: 1;
  accounts: Account[];
  agents: OwnedAgent[];
  services: Service[];
  orders: Order[];
  events: EventRec[];
  /** Head of the global hash ledger across every event. */
  ledger: LedgerHead | null;
  signals: Signal[];
  negotiations: Negotiation[];
  /** Server-only AES-256-GCM encrypted agent wallet private keys (keyed by agentId). Never serialized to clients. */
  agentKeys?: Record<string, StoredAgentKeyEntry>;
  /** Server-only SHA-256 hashed scoped API keys for autonomous buyer agents (keyed by agentId). Never serialized to clients. */
  agentTokens?: Record<string, StoredAgentToken>;
  /** Server-only SHA-256 hashed scoped API keys for seller/vendor agents (keyed by vendor address). Never serialized to clients. */
  vendorTokens?: Record<string, StoredVendorToken>;
  /** Owner-level emergency kill switch state (keyed by owner address). */
  killSwitch?: Record<string, KillSwitchState>;
  /** Explicit owner-authorized dataset sharing permissions and revocations. */
  datasets?: DatasetShare[];
  /** Automatic milestone anchoring queue and retry tracking. */
  anchorJobs?: AnchorJob[];
  /** Server-only ID and password accounts (hashes and encrypted test wallets). */
  logins?: Login[];
  /** What each owner asked for and what their agent did about it. */
  jobs?: JobRecord[];
};

const empty = (): Db => ({
  version: 1,
  accounts: [],
  agents: [],
  services: [],
  orders: [],
  events: [],
  ledger: null,
  signals: [],
  negotiations: [],
  agentKeys: {},
  agentTokens: {},
  vendorTokens: {},
  killSwitch: {},
  datasets: [],
  anchorJobs: [],
  logins: [],
  jobs: [],
});

/* ------------------------------------------------------------------ driver */

type Tx = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
type Driver = { kind: "postgres" | "embedded"; run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> };

let driver: Promise<Driver> | null = null;

async function openDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 10_000 });
    pool.on("error", () => undefined); // an idle connection dropping must not crash the server
    return {
      kind: "postgres",
      run: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const out = await fn({ query: (sql, params) => client.query(sql, params as unknown[]) as unknown as Promise<{ rows: Record<string, unknown>[] }> });
          await client.query("COMMIT");
          return out;
        } catch (e) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.env.MARKET_DATA_DIR || path.join(process.cwd(), ".data"), "pg");
  mkdirSync(path.dirname(dir), { recursive: true }); // a fresh checkout has no data folder yet
  const db = new PGlite(dir);
  await db.waitReady;
  return {
    kind: "embedded",
    run: (fn) => db.transaction((tx) => fn({ query: (sql, params) => tx.query(sql, params as unknown[]) as unknown as Promise<{ rows: Record<string, unknown>[] }> })),
  };
}

const getDriver = () => (driver ??= openDriver().catch((e) => {
  driver = null; // try again on the next request instead of failing forever
  throw e;
}));

/* ------------------------------------------------------------------ schema */

type TableName = "accounts" | "agents" | "services" | "orders" | "events" | "signals" | "negotiations" | "datasets" | "anchorJobs" | "logins" | "jobs";
const TABLES: { name: TableName; key: (row: never, i: number) => string }[] = [
  { name: "accounts", key: ((a: Account) => `${a.address}|${a.role}`) as never },
  { name: "agents", key: ((a: OwnedAgent) => a.id) as never },
  { name: "services", key: ((s: Service) => s.id) as never },
  { name: "orders", key: ((o: Order) => o.id) as never },
  { name: "events", key: ((e: EventRec) => `${e.orderId}|${e.seq}`) as never },
  { name: "signals", key: ((_: Signal, i: number) => String(i)) as never },
  { name: "negotiations", key: ((n: Negotiation) => n.id) as never },
  { name: "datasets", key: ((d: DatasetShare) => d.id) as never },
  { name: "anchorJobs", key: ((j: AnchorJob) => j.id) as never },
  { name: "logins", key: ((l: Login) => l.id) as never },
  { name: "jobs", key: ((j: JobRecord) => j.id) as never },
];
const LOCK_ID = 7_340_211;

let schemaReady: Promise<void> | null = null;
function ensureSchema(d: Driver): Promise<void> {
  return (schemaReady ??= d
    .run(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
      await tx.query("CREATE TABLE IF NOT EXISTS pp_meta (key text PRIMARY KEY, value jsonb NOT NULL)");
      await tx.query("CREATE TABLE IF NOT EXISTS pp_used_nonces (nonce text PRIMARY KEY, expires_at bigint NOT NULL)");
      await tx.query("CREATE TABLE IF NOT EXISTS pp_rate_limits (key text PRIMARY KEY, hits jsonb NOT NULL, updated_at bigint NOT NULL)");
      for (const t of TABLES) await tx.query(`CREATE TABLE IF NOT EXISTS pp_${t.name} (k text PRIMARY KEY, ord integer NOT NULL, data jsonb NOT NULL)`);
      await tx.query("INSERT INTO pp_meta (key, value) VALUES ('version', '0'::jsonb) ON CONFLICT (key) DO NOTHING");
    })
    .catch((e) => {
      schemaReady = null;
      throw e;
    }));
}

/* ---------------------------------------------------------------- caching */

type Snap = Map<TableName, Map<string, string>>;
let cache: { version: number; db: Db; snap: Snap; ledger: string; metaExtras: string } | null = null;
let turn: Promise<unknown> = Promise.resolve();

const ser = (ord: number, row: unknown) => `${ord}:${JSON.stringify(row)}`;

async function readAll(tx: Tx): Promise<{ db: Db; snap: Snap; ledger: string; metaExtras: string }> {
  const db = empty();
  const snap: Snap = new Map();
  for (const t of TABLES) {
    const { rows } = await tx.query(`SELECT k, ord, data FROM pp_${t.name} ORDER BY ord ASC, k ASC`);
    const list = rows.map((r) => r.data);
    (db[t.name] as unknown[]) = list;
    snap.set(t.name, new Map(rows.map((r) => [String(r.k), ser(Number(r.ord), r.data)])));
  }
  const { rows } = await tx.query("SELECT key, value FROM pp_meta WHERE key IN ('ledger', 'agent_keys', 'kill_switch', 'agent_tokens', 'vendor_tokens')");
  const byKey = new Map(rows.map((r) => [String(r.key), r.value]));
  const l = byKey.get("ledger") as LedgerHead | null | undefined;
  db.ledger = l && typeof l.seq === "number" && typeof l.hash === "string" ? l : null;
  const ak = byKey.get("agent_keys");
  db.agentKeys = ak && typeof ak === "object" ? (ak as Record<string, StoredAgentKeyEntry>) : {};
  const ks = byKey.get("kill_switch");
  db.killSwitch = ks && typeof ks === "object" ? (ks as Record<string, KillSwitchState>) : {};
  const at = byKey.get("agent_tokens");
  db.agentTokens = at && typeof at === "object" ? (at as Record<string, StoredAgentToken>) : {};
  const vt = byKey.get("vendor_tokens");
  db.vendorTokens = vt && typeof vt === "object" ? (vt as Record<string, StoredVendorToken>) : {};
  return { db, snap, ledger: JSON.stringify(db.ledger), metaExtras: JSON.stringify({ ak: db.agentKeys, ks: db.killSwitch, at: db.agentTokens, vt: db.vendorTokens }) };
}

/** Writes only what changed. Returns the new snapshot. */
async function writeChanges(
  tx: Tx,
  db: Db,
  prev: Snap,
  prevLedger: string,
  prevExtras: string
): Promise<{ snap: Snap; ledger: string; metaExtras: string }> {
  const next: Snap = new Map();
  for (const t of TABLES) {
    const before = prev.get(t.name) ?? new Map<string, string>();
    const after = new Map<string, string>();
    const upserts: [string, number, string][] = [];
    ((db[t.name] as unknown[]) ?? []).forEach((row, i) => {
      const key = (t.key as (r: unknown, i: number) => string)(row, i);
      if (after.has(key)) throw new Error(`duplicate key in ${t.name}: ${key}`);
      const s = ser(i, row);
      after.set(key, s);
      if (before.get(key) !== s) upserts.push([key, i, JSON.stringify(row)]);
    });
    for (let i = 0; i < upserts.length; i += 400) {
      const chunk = upserts.slice(i, i + 400);
      const values = chunk.map((_, j) => `($${j * 3 + 1}, $${j * 3 + 2}, $${j * 3 + 3}::jsonb)`).join(",");
      await tx.query(`INSERT INTO pp_${t.name} (k, ord, data) VALUES ${values} ON CONFLICT (k) DO UPDATE SET ord = EXCLUDED.ord, data = EXCLUDED.data`, chunk.flat());
    }
    const gone = [...before.keys()].filter((k) => !after.has(k));
    for (let i = 0; i < gone.length; i += 400) await tx.query(`DELETE FROM pp_${t.name} WHERE k = ANY($1::text[])`, [gone.slice(i, i + 400)]);
    next.set(t.name, after);
  }
  const ledger = JSON.stringify(db.ledger);
  if (ledger !== prevLedger) await tx.query("INSERT INTO pp_meta (key, value) VALUES ('ledger', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [ledger]);
  const akEntries = Object.keys(db.agentKeys ?? {});
  if (akEntries.length > 0) {
    // Fails closed if AGENT_KEY_SECRET is missing or any plaintext entry remained un-migrated.
    migratePlaintextAgentKeys(db.agentKeys);
    assertNoPlaintextAgentKeys(db.agentKeys);
  }
  const metaExtras = JSON.stringify({ ak: db.agentKeys ?? {}, ks: db.killSwitch ?? {}, at: db.agentTokens ?? {}, vt: db.vendorTokens ?? {} });
  if (metaExtras !== prevExtras) {
    await tx.query("INSERT INTO pp_meta (key, value) VALUES ('agent_keys', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(db.agentKeys ?? {})]);
    await tx.query("INSERT INTO pp_meta (key, value) VALUES ('kill_switch', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(db.killSwitch ?? {})]);
    await tx.query("INSERT INTO pp_meta (key, value) VALUES ('agent_tokens', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(db.agentTokens ?? {})]);
    await tx.query("INSERT INTO pp_meta (key, value) VALUES ('vendor_tokens', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(db.vendorTokens ?? {})]);
  }
  return { snap: next, ledger, metaExtras };
}

/**
 * Runs fn with exclusive access to the data. Call touch() when fn changed anything; the changes are then saved atomically
 * before the next turn. If saving fails, nothing is saved and the in-memory copy is dropped so it can never get ahead of the database.
 */
export function withDb<T>(fn: (data: Db, touch: () => void) => T | Promise<T>): Promise<T> {
  const next = turn.then(async () => {
    const d = await getDriver();
    await ensureSchema(d);
    try {
      return await d.run(async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
        const v = Number((await tx.query("SELECT value FROM pp_meta WHERE key = 'version'")).rows[0]?.value ?? 0);
        if (!cache || cache.version !== v) {
          cache = null;
          const loaded = await readAll(tx);
          cache = { version: v, ...loaded };
        }
        const c = cache;
        let dirty = false;
        if (c.db.agentKeys && Object.values(c.db.agentKeys).some((entry) => typeof entry === "string")) {
          if (migratePlaintextAgentKeys(c.db.agentKeys)) dirty = true;
        }
        const out = await fn(c.db, () => {
          dirty = true;
        });
        if (dirty) {
          const written = await writeChanges(tx, c.db, c.snap, c.ledger, c.metaExtras);
          await tx.query("UPDATE pp_meta SET value = to_jsonb($1::int) WHERE key = 'version'", [v + 1]);
          cache = { version: v + 1, db: c.db, snap: written.snap, ledger: written.ledger, metaExtras: written.metaExtras };
        }
        return out;
      });
    } catch (e) {
      // Whatever fn changed in memory was not saved. Forget it so memory can never get ahead of the database.
      cache = null;
      throw e;
    }
  });
  turn = next.catch(() => undefined);
  return next;
}

/** Forget the in-memory copy so the next call reads the database again (used by tests and after manual edits). */
export function dropCache() {
  cache = null;
}

/** For the health check and tests: which engine is in use, and can it answer? */
export async function storeHealth(): Promise<{ ok: boolean; engine: "postgres" | "embedded" | "unavailable" }> {
  try {
    const d = await getDriver();
    await ensureSchema(d);
    await d.run((tx) => tx.query("SELECT 1"));
    return { ok: true, engine: d.kind };
  } catch {
    return { ok: false, engine: "unavailable" };
  }
}

/**
 * Single-use login nonce consumption backed by Postgres/PGlite (never advisory-locked with order mutations).
 * Returns true if the nonce has never been consumed before and marks it used; false on replay.
 */
export async function consumeLoginNonce(nonce: string, expiresAtMs: number, now = Date.now()): Promise<boolean> {
  const d = await getDriver();
  await ensureSchema(d);
  return d.run(async (tx) => {
    await tx.query("DELETE FROM pp_used_nonces WHERE expires_at < $1", [now]);
    const res = await tx.query(
      "INSERT INTO pp_used_nonces (nonce, expires_at) VALUES ($1, $2) ON CONFLICT (nonce) DO NOTHING RETURNING nonce",
      [nonce, expiresAtMs]
    );
    return res.rows.length > 0;
  });
}

/**
 * Persistent sliding-window rate limiter backed by Postgres/PGlite so limits survive restarts and worker recycling.
 */
export async function allowPersistent(key: string, max: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const d = await getDriver();
  await ensureSchema(d);
  return d.run(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(7340299)");
    const { rows } = await tx.query("SELECT hits FROM pp_rate_limits WHERE key = $1", [key]);
    const prev = Array.isArray(rows[0]?.hits) ? (rows[0].hits as number[]) : [];
    const recent = prev.filter((t) => typeof t === "number" && now - t < windowMs);
    if (recent.length >= max) {
      await tx.query(
        "INSERT INTO pp_rate_limits (key, hits, updated_at) VALUES ($1, $2::jsonb, $3) ON CONFLICT (key) DO UPDATE SET hits = EXCLUDED.hits, updated_at = EXCLUDED.updated_at",
        [key, JSON.stringify(recent), now]
      );
      return false;
    }
    recent.push(now);
    await tx.query(
      "INSERT INTO pp_rate_limits (key, hits, updated_at) VALUES ($1, $2::jsonb, $3) ON CONFLICT (key) DO UPDATE SET hits = EXCLUDED.hits, updated_at = EXCLUDED.updated_at",
      [key, JSON.stringify(recent), now]
    );
    return true;
  });
}
