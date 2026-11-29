# System audit: real data only

Goal: everything the app shows comes from the real backend. The only simulated thing is DemoUSD (the money). Nothing invented should be able to break a demo or a team test.

## What was invented before, and is now gone

| Was | Why it was a problem | Now |
|---|---|---|
| 4 built-in vendors (CleanCo, DataFix, InsightLab, StreamFlix) with fixed listings | Looked like real sellers; tests and demos depended on them | Removed. The marketplace shows only listings real vendor accounts created |
| "Autopilot": those vendors accepted and delivered canned text by themselves | Fake deliveries, fake paid orders | Removed. Orders only move when a real vendor acts, or expire and refund |
| "Send me a test request" (a server-held fake buyer, "Demo Buyer Co") | Fake buyer, fake escrow | Removed (button, API route, account) |
| ~750 fabricated demand/paid/search rows (`lib/seed.ts`) | Made insights, trends and "average price" look real | Removed. Insights are computed from real orders and searches only; an empty market says so |
| "Includes demo data" and "demo vendor" labels | Only needed because of the above | Removed |
| Landing-page story panels with example agents and vendors | Illustration, not data | Kept, now clearly labelled "Illustration" |

**Existing stores are cleaned automatically** on the first request after the update (`purgeMock`): demo accounts, listings and signals are deleted; open orders that depended on a demo account are refunded through the normal path; **orders and the hash-chained record are never deleted** and still verify. (Before PostgreSQL, a backup was written on every save.) On the lead's store this removed 5 accounts, 4 listings and 758 signals, refunded 1 order, and the chain still verifies (23 entries).

What is still "demo" and is real in how it works: the browser demo wallet (a real test key that signs real signatures), DemoUSD amounts, and the testnet.

## Backend findings and fixes

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | A damaged or unreadable `market.json` was silently treated as an empty store, so the next write would wipe all data | High | **Fixed**, then made moot by PostgreSQL (transactions; the file store is gone) |
| 2 | A failed save left memory ahead of disk | Medium | **Fixed.** The cache is dropped and reloaded from what was really saved |
| 3 | No backup of the last good file | Medium | **Fixed**, then replaced by PostgreSQL transactions. Take regular `pg_dump` backups of your database |
| 4 | `/api/auth/verify` had no rate limit | Low | **Fixed** (60 per minute per IP) |
| 5 | No security headers | Medium | **Fixed:** nosniff, frame deny, referrer same-origin, permissions policy |
| 6 | Voice routes: confirmed they need a session and are rate limited per wallet and globally | OK | No change |
| 7 | Every marketplace route needs a session and the right role; 240 requests per minute per wallet; other users' orders return 404 (no IDOR); vendors see only a shortened owner address | OK | Covered by the e2e suite |
| 8 | Rate limiting is in memory and trusts `X-Forwarded-For` | Medium | **Open.** Fine on one server behind a trusted proxy; replace with a shared store before real traffic |
| 9 | Data was one JSON file, capped at 8 MB | Medium | **Fixed.** Now PostgreSQL (see below) |
| 10 | The sign-in challenge is a signed cookie, single use only because the cookie is deleted; a captured cookie plus signature could replay within 5 minutes | Low | **Open** (needs a server-side nonce store) |
| 11 | No Content-Security-Policy | Low | **Open** (Next inline scripts need a nonce setup) |
| 12 | The relayer key is a hot testnet key in `.env.local`; anchoring never exercised on the real chain (unfunded) | Info | **Open**, see handoff section 5 |
| 13 | MetaMask signing path not tested by hand | Info | **Open** |

No secrets are in the client bundle or source (checked for key patterns and `NEXT_PUBLIC_` use). No `dangerouslySetInnerHTML` or `eval`.

## Tests after the changes
- 98 unit tests (was 94): added purge, "an empty store invents nothing", damaged-file protection, backup behavior.
- 4 end-to-end suites rewritten to create their own vendors, owners and orders through the real API, signed by real wallets. They now also assert that the market is empty on a fresh server and that insights reflect exactly the real jobs done.
- Contracts: 11 tests (unchanged).

## Left for the team to decide
- The store still contains leftover accounts and listings from earlier test runs (for example "SellCo 2", "Pricey Data", "Browser Test Org"). They are real records, not mock data, so they were not deleted. Wipe `web/.data` (after backing it up) for a clean team start.
- For a team test, create vendors by logging in as a vendor with a demo wallet in a separate browser profile and adding listings, then buy with an owner in another profile.

## Update: PostgreSQL replaces the JSON file

Decision: no third-party backend service (Supabase etc.), because their servers can go down mid-demo. Data lives in **your own PostgreSQL**.

- **Production / team:** set `DATABASE_URL=postgres://user:pass@host:5432/dbname` in `web/.env.local`. Tables (`pp_meta`, `pp_accounts`, `pp_agents`, `pp_services`, `pp_orders`, `pp_events`, `pp_signals`) are created automatically on first start.
- **Laptop without Postgres:** leave `DATABASE_URL` empty and the app uses an embedded Postgres (PGlite) in `web/.data/pg`. Single server process only. Check which engine is live at `GET /api/health` (`postgres` or `embedded`).
- **Correctness:** each request is one transaction that takes an advisory lock; only changed rows are written; a version counter lets an in-memory copy be reused safely; any failure rolls back and drops the copy. Two servers on one database are safe.
- **Tested:** the same store code runs against embedded Postgres in unit and e2e tests, and the real `pg` driver is exercised over the Postgres wire protocol (`tests/postgres-wire.test.mts`). Tamper tests now edit rows in the database, reload, and prove the hash chain catches each edit. **Not tested against a native Postgres server**, because the Postgres binaries on this Mac are Intel-only; run `npm test` once on a machine with a real server (`DATABASE_URL` set only affects the app, tests always use throwaway databases).
- **Old data:** the pre-wipe JSON files are kept in `backups/data-<timestamp>/` (git-ignored). There is no importer; they are an archive.
- Rate limits are still in memory (finding 8).
