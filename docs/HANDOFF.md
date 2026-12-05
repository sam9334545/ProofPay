# ProofPay: team handoff & completion status

**Pitch line:** We don't sell services. We make it safe for AI agents to buy them.  
**What it is:** A payment and authority layer. An owner registers an agent wallet identity and signs EIP-712 v2 limits (`MissionCapsule`) with their wallet. A deterministic Guardian checks every purchase (with optional AI scope-drift advisory that can only make decisions stricter, never weaken a `BLOCK`). Funds lock in escrow (`DemoUSD` simulated off-chain + `ProofPayEscrow` on-chain) until the owner releases on delivered evidence. Every step is hash-chained in the Black Box and anchored on-chain.

---

## 1. Run it locally in five minutes

### Web app (off-chain + embedded Postgres)
```bash
cd web
npm install
cp .env.example .env.local      # fill AUTH_SECRET (32+ chars); leave DATABASE_URL empty for embedded PGlite
npm run dev                     # or: npm run build && npm run start -p 3000
```

### Local EVM chain (all 5 Solidity contracts on `http://127.0.0.1:8545`, chainId `84532`)
```bash
cd contracts
npm install
npm run local-chain             # compiles & deploys DemoUSD, AgentRegistry, MissionRegistry, ProofPayEscrow, AnchorLog
```
To connect the web app to the local EVM node, set in `web/.env.local`:
```env
CONTRACT_RPC_URL=http://127.0.0.1:8545
ANCHOR_RPC_URL=http://127.0.0.1:8545
# Test-only hardhat #3 relayer/guardian key pre-funded by local-rpc.mjs (NEVER use on mainnet/real funds):
ANCHOR_PRIVATE_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
GUARDIAN_PRIVATE_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
```

### Deploy to Base Sepolia (requires a funded Base Sepolia test key)
```bash
cd contracts
npm install
npm run compile
DEPLOYER_PRIVATE_KEY=0x... node scripts/deploy.mjs
```
This deploys `DemoUSD`, `AgentRegistry`, `MissionRegistry`, `ProofPayEscrow`, `AnchorLog`, calls `MissionRegistry.setEscrow`, and writes `contracts/deployments/base-sepolia.json` (automatically picked up by `web/lib/contract-relay.ts`).

---

## 2. Environment variables (`web/.env.local`)

| Variable | Purpose | Notes |
|---|---|---|
| `AUTH_SECRET` | Wallet session JWT cookies | Required (32+ chars) |
| `DATABASE_URL` | PostgreSQL URL | Empty = embedded PGlite in `web/.data/pg`. **No Supabase** |
| `OPENAI_API_KEY`, `OPENAI_*_MODEL` | Voice interpreter + AI scope-drift advisory | Optional; deterministic fallbacks run without it |
| `GNANI_API_KEY`, `GNANI_*` | Speech-to-text & text-to-speech | **Project rule: voice STT/TTS only** |
| `ANCHOR_PRIVATE_KEY` | Relayer key for `AnchorLog` / calldata / `createMission` / `registerAgent` | Testnet-only hot key |
| `GUARDIAN_PRIVATE_KEY` | EIP-712 `GuardianAttestation` signer | Optional; defaults to `ANCHOR_PRIVATE_KEY` or ephemeral key |
| `ANCHOR_RPC_URL`, `CONTRACT_RPC_URL` | EVM RPC URL | Defaults to `https://sepolia.base.org` or `contracts/deployments/*.json` |
| `NEXT_PUBLIC_*_ADDRESS` | Explicit contract address overrides | Optional; overrides `deployments/*.json` |

---

## 3. Feature Completion Matrix

Status legend:
- **DONE AND TESTED**: Implemented end-to-end and verified by automated tests in this repository.
- **IMPLEMENTED, NOT LIVE-VERIFIED**: Implemented and verified locally (unit / local-EVM / E2E), pending external credentials, live Base Sepolia funds, or live browser MetaMask click-through.
- **PARTIAL**: Implemented with an explicit remaining limitation.
- **BLOCKED BY CREDENTIALS**: Requires external testnet/API credentials not present in this environment.
- **NOT IMPLEMENTED**: Not built.

| Feature (SKILL / HANDOFF) | Status | Implementation & Evidence | Notes / Remaining Gap |
|---|---|---|---|
| **EIP-712 v2 Mission Capsule** | **DONE AND TESTED** | `web/lib/capsule.ts`, `contracts/src/MissionRegistry.sol`, `web/tests/capsule.test.mts`, `contracts/test/proofpay.test.mjs` | Includes `agentWallet`, `perTxCapCents`, `reviewAboveCents`, `allowedVendors`, and `verifyingContract` domain binding. Backward-compatible with legacy v1 capsules (`isLegacyCapsule`) |
| **Agent Identity & Signed Intents (`AgentRegistry`)** | **DONE AND TESTED** | `contracts/src/AgentRegistry.sol`, `web/lib/intents.ts`, `web/app/api/market/agents/[id]/register/route.ts`, `web/lib/market-ops.ts` | Dual-signed registration (`ownerSig` + `agentSig`), server-only `agentKeys` in `pp_meta`, agent-signed `PurchaseIntent` + Guardian EIP-712 `GuardianAttestation`, verified in `ProofPayEscrow.createEscrowWithIntent` |
| **Smart Contract Integration (`DemoUSD`, `AgentRegistry`, `MissionRegistry`, `ProofPayEscrow`, `AnchorLog`)** | **IMPLEMENTED, NOT LIVE-VERIFIED** | `contracts/src/*.sol`, `contracts/scripts/local-rpc.mjs`, `contracts/scripts/verify-local-e2e.mjs`, `web/lib/contracts.ts`, `web/lib/contract-relay.ts`, `web/app/api/market/contracts/route.ts` | Fully verified against in-process EVM and live local EVM JSON-RPC (`verify-local-e2e.mjs`). Live Base Sepolia deployment & transactions require a funded `DEPLOYER_PRIVATE_KEY` / `ANCHOR_PRIVATE_KEY` |
| **Blocked-Purchase Real On-Chain Revert** | **DONE AND TESTED** (Local EVM) / **BLOCKED BY CREDENTIALS** (Base Sepolia) | `contracts/test/proofpay.test.mjs`, `contracts/scripts/verify-local-e2e.mjs`, `web/app/api/market/contracts/route.ts` (`simulate_revert`), `web/components/dashboard/orders-panel.tsx` | Runs real `eth_call` against `ProofPayEscrow` and decodes `OverBudget`, `OverPerTxCap`, `VendorNotAllowed`, `CategoryNotAllowed`, `MissionRevoked_`, `OwnerPaused_`, `MissionExpired`. Never faked in UI |
| **Controlled Delegation (Depth 3 + Attenuation)** | **DONE AND TESTED** | `web/lib/agents.ts`, `contracts/src/MissionRegistry.sol`, `web/tests/policy.test.mts`, `contracts/test/proofpay.test.mjs` | Child budget, expiry, category, `perTxCap`, `reviewAbove`, and `allowedVendors` can only narrow parent rules; max depth 3 |
| **ProofPay Guardian (Deterministic Rules + REVIEW/BLOCK/APPROVE)** | **DONE AND TESTED** | `web/lib/market.ts` (`guardianCheck`), `web/app/api/market/orders/[id]/route.ts` | 11+ deterministic checks (`KILL_SWITCH_CLEAR`, `AGENT_ACTIVE`, `CAPSULE_SIGNED`, `CAPSULE_UNCHANGED`, `NOT_EXPIRED`, `CATEGORY_ALLOWED`, `LISTING_ACTIVE`, `NOT_SELF_DEAL`, `AMOUNT_VALID`, `PRICE_MET`, `BUDGET_AVAILABLE`, `VENDOR_ALLOWED`, `PER_TX_CAP`) + `reviewAbove` / `ask_owner` |
| **AI Scope-Drift Advisory** | **DONE AND TESTED** (deterministic fallback) / **IMPLEMENTED, NOT LIVE-VERIFIED** (live OpenAI) | `web/lib/scope-drift-ai.ts`, `web/tests/features.test.mts` | Timeout-safe OpenAI JSON advisory with deterministic fallback. Hard rule verified by tests: AI can escalate `APPROVE -> REVIEW/BLOCK`, never weaken `BLOCK` |
| **Global Emergency Kill Switch** | **DONE AND TESTED** | `web/lib/advanced-features.ts`, `web/app/api/market/kill-switch/route.ts`, `contracts/src/MissionRegistry.sol` (`activateKillSwitch` / `resumeFromKillSwitch`), `web/components/dashboard/dashboard.tsx` | Confirmation modal, cascading revocation of all active agents, negotiation cancellation, `ownerPaused` enforcement, resume without un-revoking revoked agents |
| **Guided 4-Minute Acme Demo** | **DONE AND TESTED** | `web/app/api/market/demo/scenario/route.ts`, `web/components/dashboard/guided-demo.tsx`, `web/tests/e2e_demo_and_features.py` | Real vendor accounts, manual owner signing/revocation/funding/release steps, blocked StreamFlix attempt, CleanCo delivery, verify link, and reset |
| **Automatic Milestone Anchoring** | **DONE AND TESTED** (Queue & Local EVM) / **BLOCKED BY CREDENTIALS** (Base Sepolia) | `web/lib/market-ops.ts` (`queueMilestoneAnchor`, `processAnchorJobs`), `web/lib/anchor*.ts`, `web/app/api/market/anchors/retry/route.ts` | Queues on `ESCROW_FUNDED`, `DELIVERED`, `PAYMENT_RELEASED`, `REFUNDED`, `EXPIRED_REFUNDED`; prevents duplicate `(orderId, headHash)` anchors; supports `AnchorLog.anchor` & 72-byte calldata; non-blocking failures with retry |
| **Time Machine (Historical Replay)** | **DONE AND TESTED** | `web/lib/advanced-features.ts` (`replayTimeMachine`), `web/app/api/market/time-machine/route.ts`, `web/components/dashboard/time-machine.tsx`, `web/tests/features.test.mts` | Reconstructs agent existence, signature timestamp, revocation timestamp, and escrow spend from historical audit events and compares side-by-side with current policy (`SIMULATED HISTORICAL REPLAY`) |
| **Digital Immune System (SIMULATED)** | **DONE AND TESTED** | `web/lib/advanced-features.ts` (`computeImmuneSystem`), `web/app/api/market/immune/route.ts`, `web/components/dashboard/immune-panel.tsx` | Computes anomaly scores, signals, and blast radius from real blocked/velocity/dispute history; clearly labelled `SIMULATED` |
| **Dataset-Sharing Permission Flow** | **DONE AND TESTED** | `web/lib/advanced-features.ts`, `web/app/api/market/datasets/route.ts`, `web/components/dashboard/datasets-panel.tsx`, `web/components/vendor/vendor-dashboard.tsx` | Owner authorizes scoped metadata/fields + SHA-256 fingerprint; vendor sees only active shares for their wallet; instant revocation; audit-logged |
| **Voice Follow-Ups & Autonomous vs Ask-Owner Mode** | **DONE AND TESTED** (Local parser & mode checks) / **IMPLEMENTED, NOT LIVE-VERIFIED** (Cloud STT/TTS) | `web/lib/voice-parse.ts`, `web/lib/voice-prompt.ts`, `web/components/dashboard/voice-agent.tsx`, `web/components/dashboard/manual-form.tsx` | Asks follow-up for approval mode (`autonomous` vs `ask_owner`) and speed/price/quality priority; displays policy summary before confirmation; live Gnani/OpenAI audio requires API keys |
| **Category Normalization** | **DONE AND TESTED** | `web/lib/agents.ts` (`normalizeCategory`), `web/app/api/market/agents/route.ts`, `web/lib/market-ops.ts` | Normalizes aliases/case/hyphens across agents, services, search, and contracts to prevent bypasses |
| **Lineage Graph Enhancements** | **DONE AND TESTED** | `web/lib/lineage.ts`, `web/components/dashboard/lineage-map.tsx` | Displays depth (`D0`–`D3`), blocked-agent indicator badges, permission attenuation details, agent wallet ID, and reduced-motion-safe cascade revocation feedback |
| **Contextual Reputation & Spend Review** | **DONE AND TESTED** | `web/lib/market-ops.ts` (`vendorBadges`, `spendReview`), `web/lib/search.ts`, `web/tests/e2e_insights.py` | Computed strictly from real settled orders and vendor responses |
| **Agent-to-Agent Negotiation** | **DONE AND TESTED** | `web/lib/negotiate.ts`, `web/app/api/market/negotiations/*`, `web/tests/negotiation.test.mts` | Top-3 shortlist, bounded concession rounds, owner question gate, vendor approval inbox, hash-chained transcript |
| **MetaMask Manual Browser QA** | **IMPLEMENTED, NOT LIVE-VERIFIED** | `web/lib/wallet-client.ts`, `web/components/welcome-wizard.tsx`, `web/components/dashboard/sign-capsule.tsx` | EIP-6963 discovery, `eth_signTypedData_v4`, `forWallet` v2 domain, Base Sepolia switching, rejection handling implemented; requires manual click-through with MetaMask extension |
| **Visual 3D Landing Capsule** | **NOT IMPLEMENTED** (Out of MVP core scope; landing uses GSAP/SVG mascot story) | `web/components/rooms/*`, `web/components/dive/*` | Existing interactive GSAP landing retained intentionally per handoff |

---

## 4. Testing & Verification Commands

```bash
# 1. Smart contracts (compile + 11 EVM tests + local JSON-RPC end-to-end across all 5 contracts)
cd contracts
npm install
npm test
node scripts/verify-local-e2e.mjs

# 2. Web unit tests (137 tests), production build, and all 5 Python E2E suites
cd ../web
npm install
npm test
npm run build
AUTH_SECRET=test-secret-key-at-least-32-characters-long python tests/run_e2e.py
```

---

## 5. Known Limitations & Security Notes

1. **Testnet-only / Simulated DemoUSD:** Off-chain escrow amounts and `DemoUSD` ERC-20 tokens have zero real monetary value.
2. **Base Sepolia live deployment:** `contracts/scripts/deploy.mjs` and `web/lib/contract-relay.ts` are ready for Base Sepolia, but require a funded Base Sepolia `DEPLOYER_PRIVATE_KEY` and `ANCHOR_PRIVATE_KEY` to broadcast live transactions to `sepolia.base.org`.
3. **Agent key custody in prototype:** Each agent's signing key is generated server-side and stored exclusively in `pp_meta` (`agent_keys`) — never returned to browsers or client bundles. In a multi-host production deployment, move agent keys to a dedicated KMS/HSM.
4. **Rate limiting:** In-memory rate limits reset on server restart (`web/lib/rate-limit.ts`). Replace with Redis/Postgres for multi-instance production.
5. **Pre-existing lint items:** `eslint` passes cleanly on all modified/newly added files; a few pre-existing components outside this pass (`welcome-wizard.tsx`, `verify-page.tsx`, `profile-page.tsx`, etc.) retain their original lint warnings/errors and were left untouched where unrelated.
6. **MetaMask browser QA:** Automated tests exercise real `viem` wallet signing (identical EIP-191 / EIP-712 payloads), while physical MetaMask extension click-through requires a browser session.
