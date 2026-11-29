# ProofPay: team handoff

**Pitch line:** We don't sell services. We make it safe for AI agents to buy them.
**What it is:** a payment and authority layer. An owner signs limits for an AI agent with their wallet. A Guardian (plain rules, no AI in the decision) checks every purchase against those limits. Money sits in escrow until the owner is satisfied. Every step goes into a tamper-evident record anyone can check.

This document is for the people continuing the work. It says what runs today, how to run it, what was deliberately left, and what to do next in priority order. Compared against `SKILL (1).md` section 11.1 (the scope matrix) and `docs/PROOFPAY_PRD_TRD.md`.

---

## 1. Run it in five minutes

```bash
cd web
npm install
cp .env.example .env.local      # then fill the values below
npm run dev                     # or: npm run build && npm run start -p 3000
```

`.env.local` (never commit it; it is git-ignored):

| Name | Needed for | Notes |
|---|---|---|
| `AUTH_SECRET` | login cookies | any long random string (32+ characters) |
| `DATABASE_URL` | the database | your own PostgreSQL URL. Empty = embedded Postgres in `web/.data/pg` (one server only). **No Supabase** (project rule) |
| `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `OPENAI_STT_MODEL`, `OPENAI_TTS_MODEL` | voice agent brain | optional; a local rule-based fallback runs without it |
| `GNANI_API_KEY` (+ `GNANI_*` model/voice names) | speech to text and text to speech | **project rule: this key is for voice only** |
| `ANCHOR_PRIVATE_KEY` | writing anchors to Base Sepolia | testnet-only relayer key. Already generated on the lead's machine; **generate your own** (see section 5) |
| `ANCHOR_RPC_URL` | optional | defaults to `https://sepolia.base.org` |

**Project rules (CLAUDE.md):** do not add Supabase (login is stateless wallet signing plus a signed cookie); use the Gnani key only for voice.

**Demo logins:** the welcome page offers "Use a demo wallet". It creates a test key kept in the browser (`localStorage`, `pp_demo_wallet_key_v1`) that signs exactly like MetaMask. Warn people never to send real money to it. MetaMask works too and was **not** manually tested in a browser by the lead (it cannot be automated); someone on the team should do a manual pass.

**Tests**

```bash
cd web
npm test                 # 124 unit tests (rules, hash chain, signing, anchors, lineage layout, negotiation, voice streaming)
npm run build && npm run test:e2e   # 4 end-to-end suites against a throwaway server on :3100
cd ../contracts
npm install
npm test                 # compiles with solc-js and runs 11 tests on an in-process EVM
```

All of the above passed on the lead's machine at handoff. The e2e runner uses its own port and data folder, so it never touches `web/.data`.

---

## 2. Map of the code

```
web/
  app/                    pages and API routes (Next.js 16 App Router, React 19, Tailwind 4)
    api/auth/*            wallet login: challenge, verify, session, switch role
    api/market/*          agents, sign, services, orders, anchor, share, search, insights, stats...
    api/verify/[token]    public receipt for the verify page
    api/market/negotiations  start, answer, cancel, approve, narrate (agent-to-agent negotiation)
    api/market/review     owner spend review
    api/voice/*           Gnani/OpenAI speech, the voice interpreter, and /stream (reply spoken as it is written)
  lib/
    capsule.ts            EIP-712 Mission Capsule (typed data, hash, verify). Shared by server, browser and tests
    agents.ts             agent + policy rules, attenuation, depth limit
    market.ts             Guardian (guardianCheck), scope drift, delivery checks, types
    market-ops.ts         every marketplace operation (pure functions over the store)
    market-store.ts       PostgreSQL store (DATABASE_URL, or embedded PGlite): transactions, advisory lock, changed-rows-only writes
    hashchain*.ts         the Black Box: per-order chains + global ledger
    anchor.ts             on-chain anchor format (72 bytes), decode, compare, fetch from public RPC
    anchor-relay.ts       server-only: sends the anchor transaction with the relayer key
    lineage.ts            delegation-map layout (pure geometry)
    insights.ts, search.ts  seller insights and market search (search.ts has trustScore)
    negotiate.ts          negotiation engine: top-3 heap shortlist, concession curves, bounded rounds, questions gate (pure, no storage)
    negotiate-say.ts      optional AI wording for negotiation rounds (never changes a price)
    voice-stream.ts       ReplyExtractor + SpeechChunker (speak while the reply is still being written)
    voice-prompt.ts       shared prompt/schema for the voice interpreter (intent and reply come first)
    wallet-client.ts      MetaMask + demo wallet signing in the browser
  components/             dashboard/, vendor/, verify-page.tsx, verify-proofs.tsx, anchor-button.tsx ...
  tests/                  *.test.mts (node:test), e2e_*.py, verify_chain.py (independent Python check)
contracts/
  src/                    DemoUSD, MissionRegistry, ProofPayEscrow, AnchorLog
  test/                   in-process EVM tests (harness.mjs, proofpay.test.mjs)
  scripts/                compile.mjs, deploy.mjs
```

Money everywhere in the app is **DemoUSD** (simulated). Amounts are numbers in the UI and cents on-chain.

---

## 3. Status against the docs' scope matrix

Legend: **Done** works and is tested. **Partial** works, with a named gap. **Written** exists as code/tests but is not deployed or wired. **Not built** deliberately left for the team.

| Docs item | Status | Where / what exists | What is missing |
|---|---|---|---|
| Mission Capsule + EIP-712 | **Done (off-chain)** | `lib/capsule.ts`; signed in the browser; Guardian re-checks `CAPSULE_SIGNED` and `CAPSULE_UNCHANGED` on every purchase. Policy (cap, approval threshold, vendor list) is signed through the capsule hash | Policy fields are not separate typed-data fields, so the contract cannot enforce cap/vendors yet (see 6.2) |
| Controlled delegation | **Done (off-chain), Written (on-chain)** | Helpers can only shrink budget, expiry, category, policy; depth max 3; helper bound to parent's capsule hash. `MissionRegistry.createMission` enforces the same | Agent-signed delegation (today the **owner** signs helpers; stated honestly in the UI) |
| Guardian | **Done** | 10 always-on deterministic checks plus `VENDOR_ALLOWED` and `PER_TX_CAP` when the owner sets them; outcomes **APPROVE / REVIEW / BLOCK**; REVIEW needs an explicit owner confirm to fund | Signed Guardian attestation, nonce and deadline on intents |
| Scope drift | **Partial** | Deterministic, advisory-only keyword check (`scopeDrift`) shows a "Heads up" and never changes the decision | The AI advisory layer (docs F5). Rule: it may only make a decision stricter, never approve something a rule blocked |
| Escrow create, submit, complete, reject | **Done (simulated), Written (contract)** | Off-chain state machine with delivery checks, one resubmit, expiry refunds. `ProofPayEscrow.sol` has the same flow with a real ERC-20 | The app does not call the contract yet (see 6.1). UI labels the money as SIMULATED |
| Blocked out-of-scope demo with **on-chain revert** | **Written** | Contract tests prove over-budget, wrong-category, revoked and expired purchases **revert and move no money** | Deploy + wire the app so the revert happens live on Base Sepolia (the docs' "money shot") |
| Black Box (hash chain, anchors, replay) | **Done** | Per-order chains, global ledger, public `/verify/[token]` page that re-does the maths in the browser, Python cross-check, anchor button, on-chain check on the verify page | **No anchor has been written to the real chain yet** (relayer unfunded at handoff). Automatic anchoring at milestones |
| Lineage graph | **Done** | Dashboard **List / Map** toggle; blocked purchases dashed red; revoked subtree grey; click for details and Revoke | Cascade animation (nice to have) |
| Lazy cascading revocation | **Done (off-chain), Written (on-chain)** | `revokeCascade` in the app; `MissionRegistry.isActive` walks ancestors so one write stops everything below | Same wiring as escrow |
| Time Machine | **Not built** | | Dry-run an intent against the capsule as of an earlier time |
| Kill switch | **Not built** | Per-agent revoke only | Pause/resume everything for an owner |
| Immune system | **Not built** | | Docs say SIMULATE, label it clearly |
| Contextual reputation | **Done (real)** | Per-category job stats and seller badges (`vendorBadges`) | |
| Agent registration (ERC-8004 or simple registry) | **Not built** | | Agents prove they control a wallet |
| Guided 4-minute demo (SKILL section 11.3) | **Not built** | The pieces exist (data-cleaning flow, blocked attempt, revoke, verify) | A scripted scenario endpoint and a step guide panel (section 6.5) |
| Visual 3D landing capsule | **Not built** | Landing has the hand-drawn mascot/GSAP story | |

**Built beyond the docs** (the docs say "don't be a marketplace"; keep this subordinate to the authority story): vendor desk with separate vendor login and one-click Owner/Vendor switch on one wallet, marketplace search, seller insights and price benchmarks, profile page, voice agent.

---

## 4. What was added in the final pass (so you know it is new)

1. **Signed spending rules.** `Policy {perTxCap, reviewAbove, vendors[]}` on an agent. Entered in "New agent > Spending rules", shown in the sign modal in plain English, included in the capsule hash (old capsules are unchanged because an empty policy adds nothing). Helpers inherit and can only tighten (`attenuate`).
2. **Delegation depth.** `MAX_DEPTH = 3`.
3. **Guardian REVIEW.** Above `reviewAbove`, the order is created normally but funding needs `confirm: true` (button reads "Approve, lock ..."). The funding event records `approvedByOwner`.
4. **Scope-drift advisory.** Shown as "Heads up" in the purchase check.
5. **Anchoring.** `POST /api/market/orders/[id]/anchor`, `GET /api/market/anchor` (status, public address only). The record is verified before anything is sent. Rate limited to 10 per hour per wallet.
6. **Verify page** gained two sections: "Did the owner sign this agent's limits?" (browser recovers the signer; a button tries a x10 budget and shows the signature fail) and "Is it written on a public blockchain?" (browser reads the transaction from a public node and compares).
7. **Lineage map** and **SIMULATED vs REAL** note on the dashboard.
8. **Four contracts** with tests, plus a deploy script.

---

## 4b. Added after that: negotiation, streaming voice, spend review

**Agent-to-agent negotiation** (design in the session plan; rules summarised here).
- A vendor can set a private **floor price** on a listing (`Service.floorPrice`, never sent to buyers; buyers only see `negotiable: true`), choose **auto-accept** or **approve by hand**, and list up to 2 **questions** they need answered before quoting.
- The owner presses "Let my agent negotiate". `lib/negotiate.ts` shortlists the top **3** vendors with a size-3 min-heap (O(n log k)), then bargains up to **5 rounds** per vendor (alternating offers, concession curve, early stop when another vendor already has a better price): O(k * R). No AI picks prices.
- **Questions only when needed:** vendors on the shortlist may ask; the owner answers once (identical questions from two vendors are asked once), then bargaining runs with the same ceiling (`status: QUESTIONS` until answered).
- **Safety:** the agent's ceiling is fixed at start (request can only lower it, never past the agent's real left/`perTxCap`); the final price goes through the **same `guardianCheck`** at order creation and at funding (`Order.negotiation.floor` lets `PRICE_MET` accept a vendor-agreed price below the list price, but only when the stored deal and the vendor's `floorPrice` agree; the price comes from the stored negotiation, never the request); deals expire after 10 minutes and can be ordered once; 20 negotiations/day and 5 open per owner; revoking an agent cancels its waiting deals; price-sanity and scope-drift warnings; a vendor on hand-approve mode holds the deal until they approve (vendor inbox on the vendor desk).
- **Record:** each round is hash-chained inside the negotiation; the order gets a `NEGOTIATION_AGREED` event carrying the transcript hash. Optional friendlier wording (`Round.say`) is written by the model on demand (`narrate` action) and is **not** part of the hash; any line whose price does not match is replaced by plain wording.
- Policy bounds are deliberately **not** in the signed capsule (changing it would invalidate signed capsules).

**Streaming Guardian voice.** `POST /api/voice/stream` (SSE) sends the intent first, then the reply word by word, then the checked result. `lib/voice.ts` cuts the text into short phrases, records each in parallel and plays them in order (`createSpeaker`), so speech starts on the first words. Plain answers (`chat`, `need_info`) are spoken live; agent setup is announced by the app itself. Falls back to `/api/voice/interpret` if streaming fails. Measured on a laptop: first reply words about 1.2 s, short-phrase audio about 0.8 s.

**Spend review** (`/api/market/review`, dashboard tab): every purchase with its reason, price, amount saved, vendor track record and flags.

**Landing page:** full-width layout, single "Get started" button (black/green), Get-started resolves the destination during the wipe so signed-in users go straight to their dashboard.

---

## 5. Anchoring: how it works and how to switch it on

An anchor is a zero-value transaction from the relayer to itself whose data is 72 bytes: `"PPA1" | keccak(orderId) | headHash | eventCount`. Nothing private goes on-chain. Anyone can decode it from the explorer, and the verify page does so in the visitor's own browser.

**To turn it on for real:**
1. Generate your own relayer key (do not reuse anyone else's): `node -e "console.log(require('viem/accounts').generatePrivateKey())"` and put it in `web/.env.local` as `ANCHOR_PRIVATE_KEY=0x...`.
2. Print its **public** address and fund it with Base Sepolia test ETH from a faucet.
3. Restart the server. In an order's detail, press **Anchor now**, then open the verify link and confirm the green on-chain check. Then use "Change an amount" and confirm it turns red.

Not yet exercised against the real network (unit tests cover encode/decode/match; the send path needs funds). Do this first.

---

## 6. What is left, in priority order

### 6.1 Deploy the contracts and wire escrow (biggest gap)
This is the docs' core proof: the on-chain revert. Everything below exists as code; it needs wiring.

- **Deploy:** `cd contracts && npm install && npm run compile`, then `DEPLOYER_PRIVATE_KEY=0x... node scripts/deploy.mjs`. It deploys DemoUSD, MissionRegistry, ProofPayEscrow, AnchorLog, calls `setEscrow`, and writes `contracts/deployments/base-sepolia.json`. **This script has never been run**; it needs a funded throwaway testnet key.
- **Capsule on-chain:** after the owner signs in the browser, call `MissionRegistry.createMission(capsule, signature)`. Anyone can submit it (the signature is what matters), so the relayer can pay gas. The tuple is built from `typedDataFor(...).message` (see `contracts/test/proofpay.test.mjs`, function `capsule`, for the exact mapping). **A capsule signed by the web app's own code is already proven to be accepted by the contract in the tests.**
- **Funding:** the owner's wallet sends `DemoUSD.approve(escrow, ...)` then `ProofPayEscrow.createEscrow(missionId, vendor, amountCents, keccak(category), keccak(task), deadline)`. If the agent is over budget, revoked, expired or out of category, the transaction reverts with a named error (`OverBudget`, `MissionRevoked_`, `MissionExpired`, `CategoryNotAllowed`). Surface those as the Guardian's plain reasons.
- **Vendor/owner actions:** `submit`, `release`, `reject`, `refundExpired`, `claimAfterReview` mirror the existing off-chain actions one to one.
- **Keep the off-chain Guardian** as the friendly pre-check; the contract is the backstop.
- Add a "Faucet" button for DemoUSD (`DemoUSD.faucet()`: 10,000 once per day per wallet).

### 6.2 Make the on-chain rules match the off-chain rules
`MissionRegistry` enforces owner signature, nonce, budget, expiry, category, same-owner parent, parent-limits, depth 3, lazy cascading revocation. It does **not** enforce per-purchase cap, approval threshold, or vendor list, because those live inside the private capsule document.
Fix: add them to the EIP-712 typed data (a **v2** of `TYPES.MissionCapsule` in `web/lib/capsule.ts` and `CAPSULE_TYPEHASH` in the contract; bump `DOMAIN.version`), enforce them in `authorizeSpend`, and add a vendor argument to it. Also add `verifyingContract` to the domain (today the domain has only name, version, chainId, which lets the same signature be replayed on another ProofPay deployment). Old signed capsules will need re-signing.

### 6.3 Agent identity and agent-signed intents (docs F2/F3)
Today the owner's wallet funds purchases and signs helpers. The docs want the agent to hold its own key, sign each purchase intent, and have the Guardian countersign. Add an agent registry (ERC-8004 or a simple `AgentRegistry`), then `createEscrow` takes an agent signature plus a Guardian attestation.

### 6.4 Scope-drift AI advisory (docs F5)
Add an optional LLM call after the deterministic checks that returns `{drift: low|medium|high, why}`. **Hard rule:** it may only escalate APPROVE to REVIEW or BLOCK. It must never turn a failed rule into an approval. Keep the deterministic `scopeDrift` as the offline fallback. Put the prompt and the "AI advises, code decides" explanation in the UI.

### 6.5 Guided 4-minute demo (SKILL section 11.3)
Suggested shape: `POST /api/market/demo/scenario` (owner only, rate limited) that builds the Acme story (Agent A 5,000 for data work, helper B 1,500), then per-step endpoints: B tries a streaming service (BLOCK), revoke B, A buys from the demo vendor (autopilot answers), deliver, owner releases, anchor, share verify link. Add a step panel on the dashboard. Keep the **human steps manual** (sign, fund, release) so the demo shows the real control points. There are no built-in vendors any more (see docs/AUDIT.md): the scenario must create its own vendor accounts through the real API, signed by test wallets.

### 6.6 SHOULD items
- **Kill switch:** one button that revokes every active agent for an owner (a loop over `revokeAgent`, or a single `pausedUntil` on the registry).
- **Time Machine:** replay a past intent through `guardianCheck` against the capsule and balances as of a chosen time, show APPROVE/BLOCK side by side.
- **Immune System:** docs say SIMULATE. Counters and a label saying simulated.

### 6.7 Automatic anchoring
Call the anchor logic at milestones (funded, delivered, released, refunded). Failures must never block an order; queue and retry. Optionally swap the calldata anchor for `AnchorLog.anchor` (same three facts, queryable events). The verify page's `matchAnchor` would then read the event instead of the transaction input.

### 6.8 Product follow-ups the owner discussed but did not decide
- Voice agent asking follow-up questions after "I need data cleaning, budget 5000" (money vs speed vs quality), and a switch between **autonomous** and **ask the owner** modes. (Negotiation questions are built; the agent-setup follow-ups are not.)
- A dataset flow (owner shares data with a vendor).
- Revamping the category list.
These were discussed, not built. Confirm with the owner before starting.

---

## 7. Known issues and cautions

- **Committed and pushed** at the end of the negotiation work (see `git log`). Project rules: no Supabase; keep history clean on the shared branch (fetch, rebase onto the remote branch, then push).
- **Old demo accounts cannot log in.** Before the demo wallet became a real browser-held key, the server issued random demo addresses. That route was removed. Data of those accounts (for example org `test1 (DEV)`) was in the old JSON file, now archived in `backups/data-<timestamp>/` (the database was wiped clean for team testing). Nothing imports it.
- **Unsigned legacy agents** (created before signing existed) cannot spend until re-signed with their owner's wallet. Old demo-address owners cannot sign at all.
- **Storage is PostgreSQL** (see docs/AUDIT.md). Rate limits are still in memory and reset on restart.
- **Escrow money is simulated.** Do not describe it as real in the pitch. Say what is real: wallet signatures, deterministic Guardian rules, the hash-chained record, on-chain anchors, and (after 6.1) the contracts.
- **Honest limits to say out loud** (also printed on the verify page): the record proves existence and order, not that work was good or that the parties are who they say. Until the contracts are wired, completeness of the record depends on the server.
- **Contracts have not been audited** and the test EVM is in-process, not a live network. They were compiled with solc 0.8.28 (shanghai) and passed 11 tests, including accepting a capsule signed by the web app's own code. Re-run on a live testnet after deploy.
- The relayer is a hot testnet key on the server. Never reuse it for anything real. Anchoring is rate limited and sends fixed-format data only.
- `eslint` has pre-existing errors (React 19 `set-state-in-effect` in a few components, unescaped apostrophes). They predate this pass and do not affect the build. Files added in the final pass are clean.
- **Stop the embedded database cleanly.** With no `DATABASE_URL` the app uses PGlite in `web/.data/pg`. Killing the server abruptly (not Ctrl-C) mid-write corrupted it once during testing ("PGlite failed to initialize properly"). It was moved aside as `web/.data.corrupt-*` (git-ignored). Use a real Postgres (`DATABASE_URL`) for anything shared. The store now creates `.data/` itself on a fresh checkout (it used to fail).
- **Dev server is slow on first visit** (Next compiles each page on demand). For demos use `npm run build && npm run start`; `.claude/launch.json` has a `web-fast` entry (port 3002) for that.
- **Negotiation not covered yet:** no e2e (Python) suite, the vendor approval inbox and the owner question form were exercised by unit tests and API calls, not clicked through by a person; the AI wording and streaming voice need a valid `OPENAI_API_KEY`; audio itself was not listened to by the tester. Per-agent minimum vendor trust exists in the engine but has no UI control; there is no spend-velocity limit yet (only a negotiations-per-day cap).
- Three lint errors remain in `components/dashboard/voice-agent.tsx` (refs during render, set-state-in-effect) from before this work.
- A stray ignored folder `web/iit bhv/` (a build artifact from a path with a space) and an empty `contracts/script/` folder exist. Safe to delete by hand.

---

## 8. Suggested split for the team

| Person | Task | Done when |
|---|---|---|
| A | 6.1 deploy + wire capsule creation, funding and the live revert | A blocked over-budget purchase shows the contract's revert on BaseScan |
| B | 6.2 typed-data v2 (policy + verifyingContract), update `capsule.ts`, contract and all tests | Old tests updated, new tamper tests for each new field |
| C | 6.5 guided demo + 6.6 kill switch | Anyone can run the 4-minute story from a fresh account |
| D | Anchoring on the real chain (section 5), then 6.7 | A funded relayer anchors an order, verify page goes green, tamper goes red |
| E | MetaMask manual QA, mobile layout pass, accessibility pass | Checklist signed off |

Before presenting: run `npm test`, `npm run build && npm run test:e2e`, `cd ../contracts && npm test`, then click through once on the real screen share.
