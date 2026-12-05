# ProofPay

**Cryptographically constrained payment infrastructure for autonomous AI agents.**

ProofPay lets an organisation create AI agents with scoped spending budgets, sign exact **EIP-712 v2 Mission Capsules** with an owner wallet, delegate constrained budgets down a depth-limited agent hierarchy, enforce policies both in a deterministic **Guardian** engine and on-chain in Solidity smart contracts, settle purchases through **Escrow** with deliverable checks, and publish tamper-evident **hash-chained audit receipts** that anyone can verify independently in a browser or CLI script.

> [!IMPORTANT]
> **Simulated vs. Real Guarantees:**
> - **Simulated:** Token balances, escrow accounting (`DemoUSD`, 6 decimals), the Digital Immune System anomaly detector (`SIMULATED · ADVISORY ONLY`), Time Machine historical replay, and local EVM JSON-RPC (`http://127.0.0.1:8545`) when run without live Base Sepolia credentials. `DemoUSD` has zero real-world monetary value.
> - **Real:** EIP-712 typed-data signatures (`MissionCapsule` v2, `PurchaseIntent`, `GuardianAttestation`, `AgentRegistration`), deterministic Guardian policy enforcement, Solidity contract reverts (`MissionRegistry`, `ProofPayEscrow`, `AgentRegistry`, `AnchorLog`), SHA-256 hash-chained activity logs, client-side cryptographic verification on `/verify/[token]`, and PostgreSQL/PGlite persistence.

![ProofPay Landing Page](docs/screenshots/01-landing.png)

---

## Table of Contents

1. [Why ProofPay?](#why-proofpay)
2. [Key Features](#key-features)
3. [System Architecture](#system-architecture)
4. [Tech Stack](#tech-stack)
5. [Project Structure](#project-structure)
6. [Local Setup & Environment Variables](#local-setup--environment-variables)
7. [Smart Contracts](#smart-contracts)
8. [API Reference](#api-reference)
9. [Security Model & Invariants](#security-model--invariants)
10. [Testing & Verification Results](#testing--verification-results)
11. [4-Minute Guided Demo & Visual Walkthrough](#4-minute-guided-demo--visual-walkthrough)
12. [Current Status, Limitations & Manual MetaMask Guide](#current-status-limitations--manual-metamask-guide)
13. [Roadmap & Contributing](#roadmap--contributing)
14. [License](#license)

---

## Why ProofPay?

Autonomous AI agents can draft vendor briefs, negotiate prices, and initiate purchases, yet giving an LLM raw access to a treasury or payment card exposes the owner to prompt injection, scope creep, unconstrained sub-agent delegation, and silent overspending.

ProofPay separates **agent reasoning** from **spending authority**:
1. An agent **cannot spend** until its human owner signs an **EIP-712 v2 Mission Capsule** specifying category, total budget, per-transaction cap, approval threshold, allowed vendors, expiry, and delegation depth.
2. Every purchase proposal is evaluated by the **deterministic Guardian** before escrow lock—and independently verified on-chain by `MissionRegistry` and `ProofPayEscrow` using the agent's `PurchaseIntent` and Guardian's `GuardianAttestation`.
3. Advisory AI scope-drift analysis can **escalate** risk (`APPROVE` → `REVIEW` or `BLOCK`), **never weaken or override** a deterministic `BLOCK`.
4. Every state transition is appended to a **SHA-256 hash-chained Black Box** (`AnchorLog` supports 72-byte `PPA1` on-chain commitment calldata).

---

## Key Features

- **Wallet-Based Authentication (`/welcome`, `/api/auth/*`):** Passwordless SIWE-style challenge/nonce verification supporting injected EIP-1193 wallets (e.g., MetaMask) and an explicit browser-local **Demo Wallet** (`SIMULATED`) with separate **Owner** and **Vendor** role workspaces on the same wallet address.
- **EIP-712 v2 Mission Capsules & Dual-Signed Agent Identities:** Capsules bind owner limits directly to `verifyingContract` (`MissionRegistry`), `chainId`, nonce, expiry, private task hash (`capsuleHash`), per-tx cap, review threshold, vendor allowlist, and delegation flags. Helper agents (`AgentRegistry`) pair a deterministic agent key with dual signatures (`ownerSig` + `agentSig`). Backward compatibility with legacy v1 capsules is preserved cleanly and flagged in UI.
- **Deterministic Guardian + Strict AI Advisory Escalation:** Checks signature integrity, expiry, kill-switch status, revocation, category allowlist, remaining budget, per-tx cap, vendor allowlist, and owner-approval thresholds (`REVIEW` requires explicit `confirm: true`).
- **Attenuated Multi-Agent Delegation (Max Depth 3):** Parent agents can spawn sub-agents whose budget, expiry, category, per-tx cap, and approval thresholds can only stay equal or become stricter (`validateDelegationRules`). Revoking a parent cascades instantaneously to all descendants.
- **Emergency Kill Switch (`/api/market/kill-switch`):** Immediately pauses the owner account, revokes every active agent/descendant, cancels waiting negotiations, and refuses new purchase requests while preserving audit history and reversible pause state.
- **Marketplace & Reverse-Auction Negotiation Engine:** Owners search vendor listings by category, price, turnaround, and track record, or initiate multi-round structured agent-to-agent negotiations (`NegotiationInbox` / `negotiate.ts`) without exposing the vendor's private `floorPrice`.
- **Escrow State Machine & Delivery Verification:** Transitions orders cleanly across `PROPOSED` → `PENDING` → `ACCEPTED` → `SUBMITTED` → `RELEASED` (plus `BLOCKED`, `REJECTED`, `DECLINED`, `CANCELLED`, `EXPIRED`, `REFUNDED`). Format/size checks run automatically on submitted deliverables while final payout release remains an explicit owner action.
- **Hash-Chained Black Box & Public Verifier (`/verify/[token]`):** Computes deterministic SHA-256 event links, recomputes EIP-712 signatures client-side in the browser, verifies 72-byte `PPA1` calldata anchors against EVM JSON-RPC, and lets observers simulate tampering (`Change an amount`, `Delete the newest entry`, `Try raising the budget x10`) to see live verification failure.
- **4-Minute Guided Demo (`GuidedDemo`):** Interactive 7-step Acme Corp vs. Helper B vs. CleanCo scenario directly inside `/dashboard`.
- **Operational Controls:** Interactive SVG Lineage Graph (`List` / `Map`), Spend Review & CSV/JSON Audit Export, Transaction Time Machine (historical state replay), Simulated Digital Immune System (`ImmunePanel`), Scoped Dataset Sharing with SHA-256 fingerprinting and instant revocation (`DatasetsPanel`), and Streaming Voice Guardian (`/api/voice/*` with Gnani STT/TTS + OpenAI streaming + offline deterministic parser fallback).

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["Next.js 16 Client (React 19 + Viem)"]
    UI["Landing / Dashboard / Vendor / Public Verify"]
    Wallet["EIP-1193 Wallet or Local Demo Key"]
    VoiceUI["Voice Guardian UI + MediaRecorder"]
  end

  subgraph Backend["Next.js App Router API (/api/*)"]
    Auth["Auth & Role Switch\n(/api/auth/*)"]
    Guardian["Deterministic Guardian\n& Attenuation Rules"]
    AI["Scope-Drift Advisory\n(Escalate-Only)"]
    EscrowOps["Marketplace, Negotiation\n& Escrow Engine"]
    VoiceAPI["Voice API\n(Gnani STT/TTS + OpenAI)"]
    ChainRelay["Relayer & Anchor Service\n(Viem + PPA1 Encoder)"]
    Audit["SHA-256 Hash-Chained\nBlack Box"]
  end

  subgraph Storage["Relational Persistence"]
    PG["PostgreSQL (pg)\nor Embedded PGlite"]
  end

  subgraph EVM["EVM Layer (Chain ID 84532 · Local EVM or Base Sepolia)"]
    Reg["AgentRegistry.sol"]
    Mission["MissionRegistry.sol"]
    Escrow["ProofPayEscrow.sol"]
    DUSD["DemoUSD.sol (6 decimals)"]
    Anchor["AnchorLog.sol (PPA1)"]
  end

  UI --> Wallet
  UI --> Auth
  UI --> EscrowOps
  VoiceUI --> VoiceAPI
  EscrowOps --> Guardian
  Guardian --> AI
  EscrowOps --> Audit
  EscrowOps --> ChainRelay
  Auth --> PG
  Audit --> PG
  EscrowOps --> PG
  ChainRelay --> Reg
  ChainRelay --> Mission
  ChainRelay --> Escrow
  ChainRelay --> Anchor
  Escrow --> DUSD
```

### Purchase Authorization, Escrow Settlement & Proof Verification Flow

```mermaid
sequenceDiagram
  autonumber
  actor Owner
  participant Dash as ProofPay Dashboard
  participant Guard as Guardian Engine
  participant Chain as MissionRegistry / Escrow
  participant Vendor
  participant Verify as Public /verify/[token]

  Owner->>Dash: Create agent & set policy limits
  Owner->>Dash: Sign EIP-712 v2 Mission Capsule + register AgentRegistry
  Dash->>Chain: Relay registration & Mission Capsule
  Note over Dash,Chain: Agent requests purchase (PurchaseIntent signed by agent wallet)
  Dash->>Guard: Evaluate deterministic rules + AI drift check
  alt Policy Violated (e.g. wrong category or over cap)
    Guard-->>Dash: BLOCKED (logged in hash-chain)
    Dash->>Chain: Verify EVM revert (e.g. CategoryNotAllowed)
  else Policy Passed (APPROVE or confirmed REVIEW)
    Guard-->>Dash: Attestation + PurchaseIntent prepared
    Owner->>Dash: Lock funds in escrow
    Dash->>Chain: createEscrowWithIntent(...)
    Vendor->>Dash: Accept & deliver deliverable
    Owner->>Dash: Inspect deliverable & release payout
    Chain-->>Anchor: Anchor 72-byte PPA1 commitment
  end
  Verify->>Chain: Fetch public JSON + tx calldata + recover EIP-712 signer
```

---

## Tech Stack

| Layer | Technology / Library | Version (Verified) | Purpose |
| :--- | :--- | :--- | :--- |
| Frontend & SSR | Next.js (App Router, Turbopack), React | `16.4.6` / `19.3.0` | Full-stack web UI and API routes |
| Styling & Motion | Tailwind CSS v4, GSAP, Lenis | `^4.3.3` / `^3.15.1` / `^1.3.29` | Responsive editorial UI and 3D landing stage |
| Language & Validation | TypeScript | `^5` | End-to-end strict typing (`tsc --noEmit`) |
| Ethereum / EIP-712 | Viem | `^2.58.8` | EIP-712 signing, signer recovery, ABI encoding, RPC calls |
| Authentication | `jose` | `^6.2.18` | HMAC-signed HTTP-only JWT session cookies (`pp_session`) |
| Persistence | `pg` & `@electric-sql/pglite` | `^8.23.1` / `^0.6.1` | PostgreSQL wire DB or zero-config embedded PGlite store |
| Smart Contracts | Solidity + `solc` | `0.8.28` | `DemoUSD`, `AgentRegistry`, `MissionRegistry`, `ProofPayEscrow`, `AnchorLog` |
| Local EVM & Testnet Tooling | `@ethereumjs/vm`, `block`, `tx`, `common`, `util` | `^8.1.1` / `^5.x` / `^9.x` | In-process EVM tests & HTTP JSON-RPC node (`local-rpc.mjs`) |
| Voice (Optional) | Gnani API & OpenAI API | `prisma-v3.0`, `timbre-v2.5`, `gpt-4o-mini` | STT, TTS, and streaming voice parsing (local regex fallback included) |
| Testing & Linting | Node `node:test`, Python `unittest`/HTTP E2E, ESLint | Node `24.13`, Python `3.12`, ESLint `^9` | Unit, integration, contract, local-RPC, and live E2E verification |

---

## Project Structure

```text
ProofPay/
├── contracts/
│   ├── src/
│   │   ├── AgentRegistry.sol        # Dual-signed agent identity registry
│   │   ├── AnchorLog.sol            # Append-only PPA1 commitment anchor contract
│   │   ├── DemoUSD.sol              # 6-decimal simulated ERC-20 token + daily faucet
│   │   ├── MissionRegistry.sol      # EIP-712 v2 Mission Capsule & attenuation enforcement
│   │   └── ProofPayEscrow.sol       # Escrow settlement & intent/attestation validation
│   ├── scripts/
│   │   ├── compile.mjs              # Compiles Solidity 0.8.28 -> web/lib/contract-abis.ts
│   │   ├── deploy.mjs               # Deploys all 5 contracts & updates deployment manifest
│   │   ├── local-rpc.mjs            # Zero-dependency local EVM JSON-RPC node (:8545)
│   │   └── verify-local-e2e.mjs     # End-to-end JSON-RPC verification script
│   └── test/
│       ├── harness.mjs              # EthereumJS VM test harness
│       └── proofpay.test.mjs        # 11 contract verification suites
├── web/
│   ├── app/
│   │   ├── page.tsx                 # Editorial 3D scroll landing page
│   │   ├── welcome/page.tsx         # MetaMask & Demo Wallet sign-in wizard
│   │   ├── dashboard/page.tsx       # Owner command center & tabs
│   │   ├── vendor/page.tsx          # Vendor desk, negotiations & catalog
│   │   ├── profile/page.tsx         # Wallet, export & account management
│   │   ├── verify/[token]/page.tsx  # Public zero-login proof verifier
│   │   └── api/                     # Auth, Market, Contracts, Voice, Verify API routes
│   ├── components/
│   │   ├── dashboard/               # AgentTree, LineageMap, GuidedDemo, SignCapsule, Orders, TimeMachine, Immune, Datasets
│   │   ├── vendor/                  # VendorDashboard, NegotiationInbox, InsightsPanel, ServicesPanel
│   │   ├── rooms/ & dive/           # Interactive landing rooms & depth rail
│   │   ├── verify-page.tsx          # Client-side hash-chain + tamper UI
│   │   └── verify-proofs.tsx        # Client-side EIP-712 + on-chain anchor verification
│   ├── lib/
│   │   ├── capsule.ts & intents.ts  # EIP-712 v2 schemas, hashing, signature checks
│   │   ├── agents.ts                # Hierarchy & attenuation validation rules
│   │   ├── market.ts & market-ops.ts# Guardian, negotiation, escrow & order engine
│   │   ├── market-store.ts          # Serialized PostgreSQL / PGlite JSON+event store
│   │   ├── anchor.ts & anchor-relay.ts # 72-byte PPA1 encoding & RPC anchor submission
│   │   ├── contracts.ts & contract-relay.ts # Viem contract readers & relayer helpers
│   │   ├── scope-drift-ai.ts        # Escalate-only AI + deterministic heuristic checker
│   │   ├── advanced-features.ts     # Time Machine & Simulated Digital Immune System
│   │   └── voice*.ts                # Gnani + OpenAI voice pipeline & deterministic fallback
│   ├── tests/                       # 137 unit/integration tests + 5 Python E2E suites + verify_chain.py
│   ├── .env.example                 # Template environment configuration
│   └── next.config.ts               # Cache Components + security headers config
└── docs/
    ├── AUDIT.md
    ├── HANDOFF.md
    ├── PROOFPAY_PRD_TRD.md
    └── screenshots/                 # Verified live screenshots captured from localhost:3000
```

---

## Local Setup & Environment Variables

### Prerequisites

- **Node.js** `20+` (verified on `v24.13.0`) and **npm**
- **Python** `3.10+` (verified on `Python 3.12.8`) for E2E & CLI chain verification (`python` on Windows, `python3` on macOS/Linux)
- Optional: **PostgreSQL** (`DATABASE_URL`); if omitted, ProofPay automatically uses embedded `@electric-sql/pglite` stored under `web/.data/pg/`.

### 1. Install Dependencies & Compile Smart Contracts

```bash
cd contracts
npm install
npm test          # Compiles contracts -> web/lib/contract-abis.ts and runs 11 tests

cd ../web
npm install
```

### 2. Configure `web/.env.local`

Copy `web/.env.example` to `web/.env.local` and set at minimum `AUTH_SECRET`:

| Variable | Required | Default / Example | Description |
| :--- | :---: | :--- | :--- |
| `AUTH_SECRET` | Yes | `32+ random characters` | Secret key signing HTTP-only JWT session cookies (`pp_session`). |
| `DATABASE_URL` | No | *(empty → PGlite)* | PostgreSQL connection string (`postgres://...`). Empty uses embedded PGlite. |
| `CONTRACT_RPC_URL` | No | `http://127.0.0.1:8545` | JSON-RPC URL for `MissionRegistry`, `AgentRegistry`, `ProofPayEscrow` calls/reverts. |
| `ANCHOR_RPC_URL` | No | `https://sepolia.base.org` | JSON-RPC URL used when anchoring/verifying `PPA1` 72-byte commitments. |
| `ANCHOR_PRIVATE_KEY` | No | *(local test key only)* | Server relayer key used for on-chain anchoring & contract relays. **Never commit real keys.** |
| `GUARDIAN_PRIVATE_KEY` | No | *(local test key only)* | Signer key for EIP-712 `GuardianAttestation` payloads. Defaults cleanly if relaying locally. |
| `NEXT_PUBLIC_*_ADDRESS` | No | *(read from local-evm manifest)* | Overrides deployed `DEMO_USD`, `AGENT_REGISTRY`, `MISSION_REGISTRY`, `PROOF_PAY_ESCROW`, and `ANCHOR_LOG` addresses. |
| `OPENAI_API_KEY` | No | *(empty → heuristic fallback)* | Optional OpenAI key for streaming voice interpretation (`gpt-4o-mini`), scope drift advisory, and fallback STT/TTS. |
| `GNANI_API_KEY` | No | *(empty)* | Optional Gnani.ai key **exclusively for voice STT/TTS** (`prisma-v3.0`, `timbre-v2.5`). |

### 3. Run Local EVM + Web Application

In Terminal 1 (starts local EVM JSON-RPC on `http://127.0.0.1:8545`, Chain ID `84532`, and deploys all 5 contracts automatically):

```bash
cd contracts
npm run local-chain
```

In Terminal 2 (builds and runs the web app on `http://localhost:3000`):

```bash
cd web
npm run dev
# or for production mode:
npm run build && npm run start
```

Open **`http://localhost:3000`**, click **Get started**, choose **"No MetaMask? Use a demo wallet"** (or connect MetaMask), and open the **4-min guided demo** inside `/dashboard`.

---

## Smart Contracts

All 5 contracts live in `contracts/src/` and compile cleanly with **Solidity `0.8.28`** (`viaIR: true`, optimizer `200` runs). Compilation automatically regenerates `web/lib/contract-abis.ts`.

| Contract | Role & Key Functions |
| :--- | :--- |
| **`DemoUSD.sol`** | Simulated 6-decimal ERC-20 (`UNITS_PER_CENT = 10_000`) with owner `mint()`, `faucet()` (10,000 DemoUSD / 24h cooldown), `approve()`, `transfer()`, `transferFrom()`. |
| **`AgentRegistry.sol`** | Registers deterministic agent wallets (`registerAgent`) with **dual EIP-712 signatures** (`ownerSig` + `agentSig`), manages agent revocations (`revokeAgent`, `isRegistered`, `isWalletActive`), and enforces owner authority. |
| **`MissionRegistry.sol`** | Verifies **EIP-712 v2 Mission Capsules** (`MissionCapsule` bound to `verifyingContract` + `chainId`, `agentWallet`, `perTxCapCents`, `reviewAboveCents`, `allowedVendors`, `delegationAllowed`, `maxDepth`, `expiresAt`). Enforces monotonic attenuation for helpers (`registerChildMission`), cascading revocation (`revokeMission`), emergency account pause (`activateKillSwitch`, `resumeFromKillSwitch`), and spend checks (`authorizeSpend`). |
| **`ProofPayEscrow.sol`** | Locks DemoUSD from owner into escrow via `createEscrow` or `createEscrowWithIntent` (verifying `PurchaseIntent`, `AgentRegistry`, and `GuardianAttestation` signatures before calling `MissionRegistry.authorizeSpend`). Handles `acceptOrder`, `deliverWork`, `rejectWork`, `releasePayout`, `refundExpired`, `claimUnreviewed`, and `declineOrder`. |
| **`AnchorLog.sol`** | Minimal append-only `anchor(bytes calldata payload)` contract emitting `Anchored(sender, payload, timestamp)` for compact **72-byte `PPA1`** audit-head commitments (`magic[4] + orderHash[32] + headHash[32] + count[4]`). |

---

## API Reference

All routes under `/api/market/*` require a valid authenticated `pp_session` cookie (and match `role === "owner"` or `"vendor"` where scoped).

| Group | Method & Endpoint | Responsibility |
| :--- | :--- | :--- |
| **Health & Auth** | `GET /api/health` | Service health check and PostgreSQL/PGlite status. |
| | `POST /api/auth/challenge` | Issues a single-use SIWE-style login challenge nonce for a wallet address. |
| | `POST /api/auth/verify` | Verifies EIP-191 personal signature and sets HMAC JWT session cookie. |
| | `GET \| DELETE /api/auth/session` | Returns current authenticated wallet/role or logs out. |
| | `POST /api/auth/switch` | Switches the active workspace role between `owner` and `vendor` cleanly. |
| **Account & Agents** | `GET \| POST \| PATCH \| DELETE /api/market/account` | Reads, updates, or resets owner/vendor profile state. |
| | `GET \| POST \| PATCH \| PUT \| DELETE /api/market/agents` | Creates/resets/revokes agents, enforces depth/attenuation rules, prepares signing requests. |
| | `GET \| POST /api/market/agents/[id]/sign` | Generates EIP-712 v2 typed data and verifies/stores signed Mission Capsule. |
| | `GET \| POST /api/market/agents/[id]/register` | Prepares/records `AgentRegistration` dual signatures and on-chain `MissionRegistry` sync. |
| **Marketplace & Orders** | `GET \| POST /api/market/services` | Lists all active services (`?mine=1` for vendor), creates/updates vendor listings. |
| | `GET /api/market/search` | Searches listings by keyword, category, price band, delivery SLA, and rating sort. |
| | `GET \| POST /api/market/orders` | Lists role-scoped orders; proposes orders through Guardian + AI drift + `PurchaseIntent`. |
| | `GET \| POST /api/market/orders/[id]` | Fetches single order or advances escrow (`fund` with optional `confirm`, `accept`, `deliver`, `reject`, `release`, `decline`, `cancel`, `claim`). |
| | `POST /api/market/orders/[id]/anchor` | Records an on-chain 72-byte `PPA1` anchor hash against an order's log head. |
| | `POST /api/market/orders/[id]/share` | Creates or revokes a privacy-preserving public `/verify/[token]` share token. |
| | `GET /api/market/activity` · `/review` · `/export` · `/stats` · `/insights` | Audit timeline, owner spend review summary, CSV/JSON export, vendor metrics, and pricing insights. |
| **Negotiation** | `GET \| POST /api/market/negotiations` & `[id]` | Starts structured reverse-auction negotiations, submits owner follow-ups, handles vendor counter-offers. |
| **Contracts & Security** | `GET \| POST /api/market/contracts` | Reports deployed contract addresses/RPC state and executes real `eth_call` revert checks (`simulate_revert`) on blocked orders. |
| | `GET /api/market/anchor` · `POST /api/market/anchors/retry` | Verifies or retries failed pending blockchain anchor relays. |
| | `GET \| POST /api/market/kill-switch` | Queries, activates (cascading agent revocation), or resumes account emergency pause. |
| | `POST /api/market/time-machine` | Replays an intent against historical capsule, spend, and revocation state at a past timestamp. |
| | `GET /api/market/immune` | Returns rule-based `SIMULATED` anomaly flags and blast radius scores from real audit events. |
| | `GET \| POST \| PATCH /api/market/datasets` | Lists, authorizes (with SHA-256 hash & allowed field list), or revokes scoped vendor dataset shares. |
| | `POST /api/market/demo/scenario` | Drives the 7-step interactive 4-minute Acme Corp demonstration (`setup`, `create_helper`, `attempt_blocked`, `propose_legit`, `vendor_deliver`, `reset`). |
| **Public Verify & Voice** | `GET /api/verify/[token]` | Public, unauthenticated JSON proof bundle (scrubbed event log, EIP-712 capsule, anchors) used by browser & CLI verifiers. |
| | `POST /api/voice/interpret` · `stream` · `speak` · `transcribe` | Voice Guardian STT (Gnani/OpenAI), streaming parser (`voice-stream`), and TTS endpoints. |

---

## Security Model & Invariants

1. **Deterministic Final Authority:** Every `BLOCK` generated by `guardianCheck()` is non-overridable. When configured, `scopeDriftAdvisory()` can escalate `APPROVE` → `REVIEW` or `REVIEW` → `BLOCK`, never downgrade risk.
2. **Cryptographic Domain Binding & Anti-Replay:** EIP-712 v2 Mission Capsules bind `chainId`, `verifyingContract` (`MissionRegistry`), a unique random `nonce`, `capsuleHash`, and `agentWallet`. Moving a signature to another wallet, agent, nonce, or contract fails both client verification and on-chain `MissionRegistry` validation.
3. **Human Approval Thresholds (`REVIEW`):** Orders exceeding `reviewAbove` (or placed under `ask_owner` mode) require an explicit `confirm: true` flag from an authenticated human owner session.
4. **Monotonic Delegation Attenuation:** Helper agents cannot exceed parent remaining balance, parent expiry, parent category, or widen parent per-tx / review caps (`depth <= 3`). Revoking any ancestor immediately invalidates all descendants.
5. **Kill Switch Integrity:** Activating `/api/market/kill-switch` sets `killSwitch` state, revokes all active agents with timestamped reasons, cancels waiting negotiations, and leaves previously revoked agents permanently revoked even if the account pause is later lifted (`resume`).
6. **Tamper-Evident Audit Chain:** Every order event hashes its sequence index, timestamp, actor, action, payload, and `prevHash`. Editing an amount, changing an actor, swapping order, or deleting entries immediately breaks the chain in both backend storage and the zero-trust `/verify/[token]` client page.
7. **Secrets Hygiene:** No private keys or API secrets live in client bundles (`NEXT_PUBLIC_*` only holds contract addresses). `local-rpc.mjs` test keys are never committed in runtime application secrets.

---

## Testing & Verification Results

All automated checks were executed after the final code changes on branch `saima`:

| Suite / Check | Command | Observed Result | Scope & Environment |
| :--- | :--- | :--- | :--- |
| **Solidity Compilation & Contract Tests** | `cd contracts && npm test` | **11 / 11 passed** (0 failed, 0 skipped) | Compiled 5 Solidity `0.8.28` contracts + ran EthereumJS VM suites (`proofpay.test.mjs`). |
| **Local EVM JSON-RPC E2E** | `node contracts/scripts/verify-local-e2e.mjs` | **PASSED** (`LOCAL EVM JSON-RPC END-TO-END VERIFICATION PASSED`) | Spawns `local-rpc.mjs` on `:18545`, signs real v2 capsules + intents + attestations with `web/lib` and executes transactions + reverts on-chain. |
| **Web Unit & Integration Tests** | `cd web && npm test` | **137 / 137 passed** (0 failed, 0 skipped) | Covers EIP-712 v2 signing/replay, Guardian policy, PG/PGlite storage, hash-chain tamper matrix, `PPA1` anchors, AI advisory/kill switch/Time Machine/Immune/Datasets, insights, lineage, and voice streaming. |
| **ESLint** | `cd web && npm run lint` | **0 errors, 0 warnings** | Full Next.js + React Compiler + TypeScript ESLint check across `web/`. |
| **Production Build** | `cd web && npm run build` | **Passed** (38 routes compiled) | Next.js `16.4.6` Turbopack production build + `tsc` type validation. |
| **Full-Stack E2E Suites** | `cd web && python tests/run_e2e.py` | **5 / 5 suites passed** | Exercises live HTTP workflows against `next start`: `e2e_market.py`, `e2e_profile.py`, `e2e_verify.py`, `e2e_insights.py`, `e2e_demo_and_features.py` (+ `verify_chain.py`). |
| **Headless Chrome Live UI & Responsive Audit** | Headless Chrome CDP on `http://localhost:3000` | **All journeys A–F passed; 0 console errors; 0 page exceptions** | Tested desktop (`1280x800`), tablet (`768x1024`), and mobile (`390x844`) across `/`, `/welcome`, `/dashboard`, `/vendor`, `/verify/[token]` using Demo Wallet & local EVM JSON-RPC. |

> [!NOTE]
> On Windows, invoke `python tests/run_e2e.py` instead of `python3 tests/run_e2e.py` (since `npm run test:e2e` defaults to `python3`).

---

## 4-Minute Guided Demo & Visual Walkthrough

Launch the app locally, sign in with the Demo Wallet on `/welcome`, and click **4-min guided demo** inside `/dashboard`. Every spending decision, signature, escrow lock, and payout release stays explicitly manual.

### 1. Passwordless Wallet Login & Sign EIP-712 v2 Mission Capsule (Journey A)
Create **Agent A (Acme)** with a **5,000 DemoUSD** budget (`Data processing`), review the human-readable v2 summary bound to `MissionRegistry`, and sign both `AgentRegistry` dual registration and `MissionCapsule` v2 with your wallet.

| Welcome & Demo Wallet Sign-In | EIP-712 v2 Capsule Signing Modal |
| :---: | :---: |
| ![Welcome and Demo Wallet Sign-In](docs/screenshots/02-welcome-login.png) | ![EIP-712 v2 Capsule Signing Modal](docs/screenshots/03-sign-capsule-v2.png) |

### 2. Unauthorized Purchase Blocked + Real EVM Revert (Journey B)
Delegate **Helper B** (`1,500 DemoUSD`) under Agent A, then simulate an out-of-scope **4K Streaming Team Bundle** purchase from StreamFlix (`Entertainment`). The Guardian blocks it before funds move, and **Verify real EVM revert** executes `eth_call` against `MissionRegistry` / `ProofPayEscrow`, surfacing **`REAL EVM REVERT (local-evm): CategoryNotAllowed`**.

![Blocked Purchase and Real EVM Revert](docs/screenshots/04-blocked-evm-revert.png)

### 3. Authorized Escrow Settlement & Lineage Hierarchy (Journey C & F)
Revoke Helper B, have Agent A purchase **Q3 Customer Dataset Cleaning** (`1,400 DemoUSD`) from CleanCo, lock escrow manually, deliver the CSV, inspect deliverable checks, release payout, and review active badges (`SIGNED V2 ✓`, `WALLET ID ✓`, `ON-CHAIN ✓`) in List or SVG **Lineage Map** view.

| Agent Hierarchy & Badges | Interactive SVG Lineage Graph |
| :---: | :---: |
| ![Owner Dashboard Agents List](docs/screenshots/06-dashboard-agents.png) | ![Delegation Lineage Graph](docs/screenshots/07-lineage-graph.png) |

![CleanCo CSV Delivery and Escrow Payout](docs/screenshots/05-order-escrow-delivered.png)

### 4. Public Tamper-Evident Receipt Verification (Journey E)
Generate a public share link (`/verify/[token]`) and verify all hash-chained events, EIP-712 signer recovery, and 72-byte `PPA1` anchor metadata right in the browser. Trigger **"Change an amount"** (+1 DemoUSD) to observe live **Tampering detected** failure.

| Valid Zero-Login Receipt | Client-Side Tampering Detection |
| :---: | :---: |
| ![Public Receipt Verified](docs/screenshots/08-verify-public.png) | ![Tamper Detection Failure](docs/screenshots/09-verify-tamper.png) |

### 5. Voice Guardian, Marketplace, Spend Review, Time Machine, Immune, Datasets & Kill Switch (Journey D)
Inspect natural-language Voice Guardian follow-ups (`"I need research done, budget 2000"`), search vendor services, audit completed orders, replay historical state in **Time Machine**, inspect **Digital Immune System (`SIMULATED`)** anomaly signals, manage scoped **Dataset Shares**, and trigger the **Emergency Kill Switch**.

| Marketplace & Voice Follow-Up | Spend Review |
| :---: | :---: |
| ![Marketplace and Voice Guardian](docs/screenshots/10-marketplace-voice.png) | ![Owner Spend Review](docs/screenshots/11-spend-review.png) |

| Transaction Time Machine | Digital Immune System (SIMULATED) |
| :---: | :---: |
| ![Transaction Time Machine](docs/screenshots/12-time-machine.png) | ![Digital Immune System](docs/screenshots/13-immune-system.png) |

| Dataset Sharing Permissions | Emergency Kill Switch Confirmation |
| :---: | :---: |
| ![Dataset Sharing Permissions](docs/screenshots/14-datasets.png) | ![Emergency Kill Switch Modal](docs/screenshots/15-kill-switch-modal.png) |

### 6. Vendor Workspace & Responsive Mobile Layout
Switch the same wallet to **Vendor** to publish services, manage incoming escrow orders, and answer negotiations—or operate cleanly on mobile (`390×844`).

| Vendor Dashboard (`/vendor`) | Mobile Owner Dashboard (`390×844`) |
| :---: | :---: |
| ![Vendor Dashboard](docs/screenshots/16-vendor-dashboard.png) | ![Mobile Dashboard](docs/screenshots/17-mobile-dashboard.png) |

---

## Current Status, Limitations & Manual MetaMask Guide

### Honest Scope & Verified Limitations
- **Simulated Funds (`DemoUSD`):** All token balances and escrow settlements inside the marketplace use simulated 6-decimal `DemoUSD` without fiat rails or mainnet value.
- **Automated Checks Used Local EVM & Demo Wallet:** Smart contracts, EIP-712 v2 signatures, and EVM reverts (`local-evm`, Chain ID `84532`) were verified live against the local EthereumJS JSON-RPC node (`local-rpc.mjs`). **Live Base Sepolia RPC transactions, external MetaMask browser extension prompts, live OpenAI API inference, and live Gnani.ai STT/TTS audio calls were NOT executed in this offline environment** (API keys were intentionally unset; voice and scope-drift cleanly exercised deterministic fallbacks).
- **Landing Mobile Viewport Measurement:** Interactive app routes (`/welcome`, `/dashboard`, `/vendor`, `/verify/[token]`) measure `scrollWidth <= innerWidth` at `1280×800`, `768×1024`, and `390×844`. On the 3D landing stage (`/`), Chrome mobile emulation scaled initial layout viewport to `453px` width without visible clipping (`overflow-hidden` stage).

### Manual MetaMask & Base Sepolia Checklist (When Extension & Keys Are Present)
1. Install MetaMask in Chrome/Brave and add/select **Base Sepolia** (Chain ID `84532`, or add Custom Network `http://127.0.0.1:8545`, Chain ID `84532` for local EVM testing).
2. Configure `ANCHOR_RPC_URL` / `CONTRACT_RPC_URL`, `ANCHOR_PRIVATE_KEY` (funded Base Sepolia test account), and deployed `NEXT_PUBLIC_*_ADDRESS` contract addresses in `web/.env.local`.
3. Open `/welcome`, click **Connect MetaMask**, sign the SIWE challenge popup, and create your Owner profile.
4. Click **Sign** on an agent (`Sign Agent A`): confirm MetaMask renders the EIP-712 v2 `Mission` fields cleanly (`verifyingContract`, `agentWallet`, `perTxCapCents`, `reviewAboveCents`, `allowedVendors`, `expiresAt`) and sign twice if dual-registering `AgentRegistry`.
5. Lock escrow on an order, click **Anchor proof**, and confirm the transaction hash resolves on Base Sepolia / `local-evm` in `/verify/[token]`.

---

## Roadmap & Contributing

### Planned Next Milestones
- Public Base Sepolia contract deployment & block explorer verified source publication.
- Live Gnani STT/TTS + OpenAI streaming verification under funded API keys.
- Production hardware-wallet / Safe multisig owner policies and automated webhook notifications for `REVIEW` approvals.

### Contributing
1. Fork or branch cleanly from the active development baseline (keep `main` stable until PR review).
2. After changes to `contracts/src/*.sol`, run `cd contracts && npm test` to regenerate `web/lib/contract-abis.ts`.
3. Ensure `cd web && npm run lint && npm test && npm run build` and `python tests/run_e2e.py` pass before opening a pull request.
4. Never commit `.env.local`, private keys, or generated PGlite database directories (`web/.data/`).

---

## License

No repository-wide `LICENSE` file is currently included in this repository. All rights remain reserved by the repository owners unless an explicit open-source license is added at the project root.
