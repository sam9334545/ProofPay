# ProofPay

**Safe autonomous AI agent payments within wallet-signed spending limits.**

ProofPay lets users define exact spending boundaries for AI agents (budget, per-purchase cap, category, allowed vendors, and expiry) signed with an Ethereum wallet. Agents can autonomously discover services, verify seller track records, negotiate prices, lock escrow, check delivered work, and trigger payouts—while deterministic policy rules, Solidity smart contracts on **Base Sepolia**, and tamper-evident **SHA-256 audit receipts** prevent prompt-injected or off-policy spending.

---

### Quick Summary for Reviewers

| Item | Link / Status |
| :--- | :--- |
| **Live Web App** | **[https://proof-pay-psi.vercel.app](https://proof-pay-psi.vercel.app)** *(Vercel + Neon PostgreSQL)* |
| **Demo Video** | *Coming soon — walkthrough video link will be added here* |
| **Base Sepolia Escrow Contract** | **[`0xf498...2202` on BaseScan](https://sepolia.basescan.org/address/0xf498eb93dad4ff8a376b050ca7c0b912a7022202)** *(Chain ID `84532`)* |
| **System Architecture** | **[Architecture Diagram (`docs/architecture.svg`)](docs/architecture.svg)** *(also shown below)* |
| **External Agent Support** | REST API (`/api/agent/*`), zero-dependency TypeScript/ESM SDK (`sdk/proofpay-agent.mjs`), and stdio MCP server (`sdk/proofpay-mcp-server.mjs`) |

> [!NOTE]
> **Real vs. Simulated Boundaries:**
> - **Real:** EIP-191 wallet sign-in, EIP-712 v2 signed spending limits, deterministic Guardian rule enforcement, depth-3 attenuated helper delegation, deployed Base Sepolia Solidity contracts & on-chain custom reverts, AES-256-GCM agent key encryption, autonomous discovery/negotiation/escrow-locking loops, SHA-256 hash-chained receipts (`/verify/[token]`), Neon PostgreSQL storage, and live OpenAI/Gnani calls when configured.
> - **Simulated:** Token balances and escrow payouts use simulated **`DemoINR`** (backed by the 6-decimal **`DemoUSD`** testnet ERC-20 token, zero monetary value). Digital Immune System (`SIMULATED · ADVISORY ONLY`), Time Machine historical replay, offline GSTIN check-digit invoices, and `[DEMO]` CleanCo sample CSV deliveries are simulated evaluation features.

![ProofPay System Architecture](docs/architecture.svg)

---

## Visual Feature Walkthrough

### 1. Landing Experience & Interactive Onboarding (`/`, `/welcome`)
![ProofPay Interactive Landing Page](docs/screenshots/01-landing.png)
*Interactive scroll experience introducing signed spending limits (`Agent A` → `Helper B`) and routing owners and sellers cleanly to their workspaces.*

![Passwordless Wallet Authentication & Onboarding](docs/screenshots/02-welcome-login.png)
*Passwordless wallet login via MetaMask (EIP-191 single-use challenge nonce) or a browser-local **Demo Wallet (`SIMULATED`)**, plus **Owner / Vendor** role selection and **EN / हिन्दी** localization.*

---

### 2. Wallet-Signed Spending Limits & Live Token Balances (`SignCapsule`)
![EIP-712 v2 Mission Capsule Signing Modal](docs/screenshots/03-sign-capsule-v2.png)
*Before an agent can spend, the owner signs EIP-712 v2 limits bound to `MissionRegistry` (budget, per-tx cap, review threshold, category, expiry, and `AgentRegistry` dual-signed identity) while viewing live owner and agent wallet balances.*

---

### 3. Autonomous Agent Buying Loop, Guardian Defense & Real EVM Reverts
![Deterministic Guardian Block & Real EVM Revert](docs/screenshots/04-blocked-evm-revert.png)
*Every purchase proposal—whether initiated by the **Run autonomously** agent loop, external SDK/MCP, or UI—passes deterministic Guardian rules plus escalate-only AI scope-drift checks. Clicking **Verify real EVM revert** executes an `eth_call` on `ProofPayEscrow` returning real Solidity custom errors (`CategoryNotAllowed`, `OverBudget`).*

---

### 4. Escrow Settlement, Payment Promise & 4-Minute Guided Demo
![Escrow Delivery, Verification & 4-Min Guided Demo](docs/screenshots/05-order-escrow-delivered.png)
*Escrows follow a strict lifecycle (`PROPOSED → PENDING → ACCEPTED → SUBMITTED → RELEASED` / `DISPUTED`) with automated format/size/SHA-256 deliverable checks, a 72h MSMED-aligned **Payment Promise** auto-release window, printable GST invoices (`CGST+SGST` / `IGST`), and a 7-step interactive demo.*

---

### 5. Control Plane, Trust Badges, Pause/Resume & Lineage Graph
![Owner Dashboard Agents & Trust Badges](docs/screenshots/06-dashboard-agents.png)
*Agent cards surface live cryptographic badges (`SIGNED V2 ✓`, `WALLET ID ✓`, `AUTONOMOUS`), **Run autonomously** trace execution, **API / MCP** key minting (`pp_agt_...`), **W3C VC 2.0 (`did:pkh`)** export, temporary **Pause / Resume**, and cascading **Revoke**.*

![Temporary Agent Suspend and Resume](docs/screenshots/20-suspend-pause.png)
*Temporary **Pause / Resume** freezes child spend immediately (`SUSPENDED`) without permanently destroying budget allocations or lineage.*

![Delegation Lineage Graph](docs/screenshots/07-lineage-graph.png)
*Visual delegation tree (`MAX_DEPTH = 3`) enforcing monotonic limit attenuation—sub-agents can never widen parent caps, categories, or vendor allowlists.*

---

### 6. Contextual Reputation & Negotiation Court
![Contextual Agent and Vendor Reputation Tab](docs/screenshots/18-reputation.png)
*Category-scoped reputation computed strictly from verified order events and recorded without duplicates on `ReputationRegistry.sol`—no fake star ratings.*

![Negotiation Court Split Settlement Panel](docs/screenshots/19-negotiation-court.png)
*When work is disputed, **Negotiation Court** enforces counterparty response windows, pairs automated deliverable checks with evidence, and settles deterministic 0%–100% splits atomically in `ProofPayEscrow.sol`.*

---

### 7. Zero-Login Public Proof Verifier & Tamper Detection (`/verify/[token]`)
![Public Proof Verification Page](docs/screenshots/08-verify-public.png)
*Share links allow anyone to verify an order without logging in: personal PII is scrubbed, EIP-712 owner signatures are recovered in the browser, and Base Sepolia contract bindings (`0xd4b08c...72ee6f`) are exposed openly.*

![Client-Side Tampering Detection](docs/screenshots/09-verify-tamper.png)
*Interactive audit controls let reviewers raise a local budget (`×10`) or perturb history to see immediate signature / SHA-256 verification failure (`✗ This signature does not match these limits`).*

---

### 8. Voice Guardian, Marketplace & Spend Review
![Voice Guardian Assistant & Vendor Marketplace](docs/screenshots/10-marketplace-voice.png)
*The **Talk to your Guardian** assistant (Gnani STT/TTS + OpenAI streaming + deterministic offline fallback) turns natural-language requests into policy-compliant agents alongside a filterable `DemoINR` vendor marketplace.*

![Spend Review Dashboard](docs/screenshots/11-spend-review.png)
*Consolidated paid spend in `DemoINR`, negotiation savings metrics, per-order rationale, and audit-ready CSV/JSON exports.*

---

### 9. Data Governance, Simulation Tools & Emergency Kill Switch
![Dataset Sharing Permissions](docs/screenshots/14-datasets.png)
*Explicit per-vendor **field-minimized** dataset sharing (`fieldsAllowed` strips disallowed PII columns like `ssn` automatically), SHA-256 content fingerprinting, and instant revocation.*

![Transaction Time Machine Simulation](docs/screenshots/12-time-machine.png)
*Historical policy replay (`SIMULATED HISTORICAL REPLAY`) evaluating how past capsule limits, revocations, and escrow balances would adjudicate a purchase at any timestamp.*

![Digital Immune System Alerts](docs/screenshots/13-immune-system.png)
*Rule-based behavioral anomaly scoring (`SIMULATED · ADVISORY ONLY`) surfaced from real blocked attempts with blast-radius summaries—never altering deterministic Guardian rules.*

![Emergency Kill Switch Confirmation Modal](docs/screenshots/15-kill-switch-modal.png)
*Account-wide emergency kill switch permanently revoking all active agents, halting waiting negotiations, and recording the audit reason.*

---

### 10. Vendor Seller Desk & Mobile Responsive Layout
![Vendor Seller Dashboard & Service Listing](docs/screenshots/16-vendor-dashboard.png)
*Full seller workspace on `/vendor` with live `DemoINR` escrow stats, **Seller Agent API** key management (`pp_vnd_...`), private walk-away negotiation floors, pricing insights, and instant owner/vendor role switching.*

![Mobile Responsive Layout](docs/screenshots/17-mobile-dashboard.png)
*Clean responsive layout across desktop, tablet, and `390×844` mobile viewports.*

---

## Deployed Base Sepolia Smart Contracts (Chain ID `84532`)

Manifest saved at [`contracts/deployments/base-sepolia.json`](contracts/deployments/base-sepolia.json) (Solidity `0.8.28`, compiled ABIs in [`web/lib/contract-abis.ts`](web/lib/contract-abis.ts)):

| Contract | Deployed Address | Explorer Link | Role |
| :--- | :--- | :--- | :--- |
| **`DemoUSD`** | `0x65d3ef31ed0d1ebafeb43758fce23e904e10db10` | [View on BaseScan](https://sepolia.basescan.org/address/0x65d3ef31ed0d1ebafeb43758fce23e904e10db10) | 6-decimal testnet ERC-20 token + daily faucet |
| **`AgentRegistry`** | `0x5739364508c6412b46b68d237cb26f2c96c8989c` | [View on BaseScan](https://sepolia.basescan.org/address/0x5739364508c6412b46b68d237cb26f2c96c8989c) | Dual-signed (`ownerSig` + `agentSig`) agent wallet registry |
| **`MissionRegistry`** | `0xd4b08cd65500757b43ce6bb613ed36e73f72ee6f` | [View on BaseScan](https://sepolia.basescan.org/address/0xd4b08cd65500757b43ce6bb613ed36e73f72ee6f) | EIP-712 v2 limits, depth-3 helpers, pause/resume & kill switch |
| **`ProofPayEscrow`** | `0xf498eb93dad4ff8a376b050ca7c0b912a7022202` | [View on BaseScan](https://sepolia.basescan.org/address/0xf498eb93dad4ff8a376b050ca7c0b912a7022202) | Intent + Guardian verified escrow, custom reverts & Dispute Court splits |
| **`AnchorLog`** | `0x0824924abf25cc9e7eedf17e7429e7f9cb5ff898` | [View on BaseScan](https://sepolia.basescan.org/address/0x0824924abf25cc9e7eedf17e7429e7f9cb5ff898) | Append-only 72-byte on-chain order audit commitments |
| **`ReputationRegistry`** | `0x8dda5c0de8407343e66033bb308e5698e87057e2` | [View on BaseScan](https://sepolia.basescan.org/address/0x8dda5c0de8407343e66033bb308e5698e87057e2) | Deduplicated per-category settlement statistics |

- **Public Guardian Signer:** [`0xe03287043fB6c7C4Db62E8EBAdCFfDc77b4B644C`](https://sepolia.basescan.org/address/0xe03287043fB6c7C4Db62E8EBAdCFfDc77b4B644C) (isolated from relayer)
- **Public Relayer Address:** [`0x8Fc6286043B6F350B4A546dAB46c67c910aAB1Ce`](https://sepolia.basescan.org/address/0x8Fc6286043B6F350B4A546dAB46c67c910aAB1Ce)

---

## Autonomous Agent API, SDK & MCP Integration

External AI frameworks (LangChain, CrewAI, Claude Desktop, Cursor, or custom Node/Python bots) can operate without human browser cookies using SHA-256-hashed scoped Bearer keys:

- **Buyer Agent Key (`pp_agt_...`):** Minted in `/dashboard` (`API / MCP`) -> accesses `GET /api/agent/me`, `/discover`, `/reputation`, `/orders`, `/datasets`, and `POST /api/agent/negotiate`, `/buy`, `/run`, `/datasets`, `/orders/[id]/settle`.
- **Seller Agent Key (`pp_vnd_...`):** Minted in `/vendor` (`Seller Agent API`) -> accesses `GET|POST /api/agent/seller/services`, `GET /api/agent/seller/datasets`, `GET /api/agent/seller/orders`, and `POST /api/agent/seller/orders/[id]` (`accept`, `decline`, `submit`).
- **Real CSV/JSON Cleaning Seller Worker:** Run `PROOFPAY_URL=https://proof-pay-psi.vercel.app SELLER_AGENT_KEY=pp_vnd_... node sdk/seller-worker-agent.mjs` to poll funded orders, read field-minimized buyer datasets, actually clean/deduplicate rows, and submit deliverables.
- **TypeScript/ESM SDK:** [`sdk/proofpay-agent.mjs`](sdk/proofpay-agent.mjs) (`ProofPayAgentClient`) + [`sdk/proofpay-agent.d.ts`](sdk/proofpay-agent.d.ts).
- **Stdio MCP Server (9 tools):** Run `PROOFPAY_URL=https://proof-pay-psi.vercel.app PROOFPAY_AGENT_KEY=pp_agt_... node sdk/proofpay-mcp-server.mjs`.
- **Two-Agent CLI Demo:** Run `BUYER_AGENT_KEY=pp_agt_... SELLER_AGENT_KEY=pp_vnd_... node sdk/demo-autonomous-agents.mjs`.

---

## Tech Stack & Project Structure

- **Frontend & API:** Next.js `16.4.6` (App Router, Turbopack), React `19.3.0`, TypeScript `5`, Tailwind CSS v4, GSAP, Lenis, Viem `2.58.8`, `jose` JWT.
- **Database:** PostgreSQL (`pg`) in production (Neon) or zero-config embedded `@electric-sql/pglite` locally.
- **Contracts:** Solidity `0.8.28` + `@ethereumjs/vm` local test chain (`contracts/scripts/local-rpc.mjs`).
- **Voice / AI (Optional):** OpenAI (`gpt-4o-mini`) for LLM reasoning & scope-drift checks; Gnani (`prisma-v3.0`, `timbre-v2.5`) strictly for voice STT/TTS (deterministic offline fallbacks included).

```text
ProofPay/
├── contracts/          # 6 Solidity 0.8.28 contracts, Base Sepolia manifest, deploy & VM test suite
├── web/                # Next.js 16 full-stack UI, /api/* routes, security/unit tests & Python E2E suites
├── sdk/                # ProofPayAgentClient SDK, stdio MCP server & 2-agent CLI demo script
├── docs/               # Architecture SVG, HANDOFF, PRD/TRD, Audit notes, India summary PDF & screenshots
└── reports/            # Verification & research reports
```

---

## Local Setup & Environment Variables

```bash
# 1. Compile & test smart contracts
cd contracts && npm install && npm test

# 2. Configure web/.env.local from web/.env.example (set AUTH_SECRET & AGENT_KEY_SECRET; leave DATABASE_URL blank for PGlite)
cd ../web && npm install && npm run dev
```

<details>
<summary><strong>Required &amp; optional environment variables (web/.env.example) + Vercel checklist</strong></summary>

| Variable | Purpose |
| :--- | :--- |
| `AUTH_SECRET` | **Required (32+ chars):** Signs HTTP-only session and challenge JWTs with separate audiences. |
| `AGENT_KEY_SECRET` | **Required (32+ chars / 64 hex):** AES-256-GCM encryption secret for stored agent keys (fails closed if missing). |
| `DATABASE_URL` | PostgreSQL connection string (`?sslmode=require`, required on Vercel; empty uses local PGlite). |
| `DEMO_MODE` | Set `1` to expose `/api/market/demo/scenario` (`0` by default). |
| `CONTRACT_RPC_URL` / `ANCHOR_RPC_URL` | EVM JSON-RPC endpoints (`https://sepolia.base.org` or `http://127.0.0.1:8545`). |
| `GUARDIAN_PRIVATE_KEY` / `ANCHOR_PRIVATE_KEY` | Dedicated EIP-712 Guardian key and funded relayer key (must differ). |
| `NEXT_PUBLIC_*_ADDRESS` | Explicit contract address overrides (`DEMO_USD`, `AGENT_REGISTRY`, `MISSION_REGISTRY`, `PROOF_PAY_ESCROW`, `ANCHOR_LOG`, `REPUTATION_REGISTRY`). |
| `REVIEW_WINDOW_HOURS` | Payment Promise auto-release timer in hours (default `72`, clamped at 15 days). |
| `OPENAI_API_KEY` / `GNANI_API_KEY` | Optional AI reasoning/voice and Gnani STT/TTS (**voice only**). |

</details>

---

## Security Guarantees & Verified Test Results

- **Unbreakable Limits:** AI/LLM calls can never bypass deterministic `BLOCK` decisions; `PurchaseIntent` and `GuardianAttestation` are verified on-chain.
- **No Unchecked On-Chain Claims:** `REAL ON-CHAIN` status is written only after independently verifying transaction receipts, event logs, escrow IDs, amounts, and counterparties.
- **Fair Dispute Settlement & Non-Blocking Anchoring:** Disputes require counterparty response or deadline expiry (`mutual` / `rule` split payouts); blockchain anchor jobs use a 3-stage claim/send/commit queue with no DB advisory locks held during RPC calls.
- **Persistent Security Controls:** Single-use login nonces (`pp_used_nonces`), DB-backed rate limits (`pp_rate_limits`), CSP headers (`media-src 'self' blob:`), and hashed `pp_agt_`/`pp_vnd_` API tokens.

| Suite | Command | Result (`main`) |
| :--- | :--- | :--- |
| **Solidity Contracts** | `cd contracts && npm test` | **15 / 15 passed** |
| **Local EVM JSON-RPC E2E** | `node --import ../web/tests/register.mjs contracts/scripts/verify-local-e2e.mjs` | **PASSED** |
| **Web Unit & Security Tests** | `cd web && npm test` | **203 / 203 passed** |
| **TypeScript & ESLint** | `cd web && npx tsc --noEmit && npm run lint` | **0 errors, 0 warnings** |
| **Production Build** | `cd web && npm run build` | **Passed (54 routes)** |
| **Python HTTP E2E Suites** | `cd web && python tests/run_e2e.py` | **6 / 6 suites passed** *(includes live A2A & stdio MCP)* |

---

## Complete Feature Matrix, Benefits & ProofPay USPs

| Feature | What It Does | User & Agent Benefit | ProofPay Special USP | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Black Box Audit Ledger & `AnchorLog`** | Appends every order & policy event into a `SHA-256` hash-chained ledger (`prevHash` → `eventHash`), with optional 72-byte on-chain commitments to `AnchorLog.sol` via a 3-stage claim/send/commit queue. | Gives buyers, sellers, and auditors tamper-evident proof of every autonomous action without leaking sensitive job text. | **Client-side & Python (`verify_chain.py`) zero-trust math** + non-blocking DB queue (no advisory locks held during RPC calls). | Implemented & Verified |
| **EIP-712 v2 Mission Capsules (`PPA1` / `capsuleHash`)** | Signs spending mandates (budget, per-tx cap, review threshold, category, allowed vendors, expiry) bound to Base Sepolia `MissionRegistry` (`verifyingContract` + `chainId`) while keeping task text off-chain (`taskHash`). | Prevents an agent from ever spending outside exact human-approved boundaries, even if prompt-injected. | **Readable EIP-712 prompts** paired with a single `capsuleHash` verified both off-chain and on-chain in Solidity. | Implemented & Verified |
| **Dual-Signed Identity (`AgentRegistry`) & `PurchaseIntent` / Guardian Attestation** | Owner registers an `AgentRegistry` key (`ownerSig` + `agentSig`); each spend requires an agent-signed `PurchaseIntent` plus an isolated `GuardianAttestation` signature (`GUARDIAN_PRIVATE_KEY`). | Proves both *who authorized the agent* and *which agent signed the buy* without sharing a relayer or single key. | **Separated Guardian & Relayer keys** (fails closed if missing or mismatched on-chain) protecting against forged attestations. | Implemented & Verified |
| **Deterministic Guardian + Escalate-Only AI Advisory + EVM Reverts** | Evaluates every purchase against hard policy rules, runs optional OpenAI scope-drift advisory (`LOW`/`MEDIUM`/`HIGH`), and supports read-only `eth_call` checks against `ProofPayEscrow.sol`. | Guarantees predictable enforcement while catching semantic mismatches (`REVIEW`) before funds move. | **AI can only advise or escalate — never unblock a `BLOCK`**; backed by genuine Solidity custom reverts (`CategoryNotAllowed`, `OverBudget`). | Implemented & Verified |
| **Monotonic Depth-3 Sub-Agent Delegation & Lineage Graph** | Lets agents spawn helper sub-agents (`MAX_DEPTH = 3`) in an interactive delegation tree with cascading parent revocation. | Enables multi-agent workflows where sub-agents carry only the smallest budget and scope they need. | **Contract-enforced monotonic attenuation**: helpers can never widen parent caps, categories, or vendor lists. | Implemented & Verified |
| **Autonomous Buying Loop, Private Negotiation & Seller Worker** | Agents autonomously `discover` listings, check `reputation`, `negotiate` against hidden seller `floorPrice`, buy via Guardian, and settle escrow; paired with `sdk/seller-worker-agent.mjs` for real CSV/JSON cleaning. | Eliminates manual clicking so external AI frameworks execute end-to-end A2A commerce autonomously. | **Hidden walk-away seller floor + 9-tool stdio MCP server + zero-dep TypeScript SDK** (`pp_agt_` / `pp_vnd_` scoped SHA-256 keys). | Implemented & Verified |
| **Smart Contract Escrow & Strict Receipt Verification (`ProofPayEscrow`)** | Locks funds across `PROPOSED → PENDING → ACCEPTED → SUBMITTED → RELEASED / DISPUTED` using `DemoINR` parity over 6-decimal Base Sepolia `DemoUSD`, validating receipts & event logs before writing `REAL ON-CHAIN`. | Protects buyers against non-delivery and guarantees sellers that committed payout funds actually exist. | **Zero-spoof verification**: server ignores client tx claims and parses actual `EscrowCreated`/`Released` contract logs. | Implemented & Verified |
| **Zero-Login Public Verifier & Tamper Simulator (`/verify/[token]`)** | Generates privacy-scrubbed public share links where anyone recovers EIP-712 owner signatures and verifies the `SHA-256` Black Box chain in-browser. | Lets external judges, partners, or customers verify an order without logging in or exposing PII. | Built-in **live tampering demo** (*Raise budget ×10* / corrupt history) that triggers instant red cryptographic failure. | Implemented & Verified |
| **Negotiation Dispute Court** | Freezes disputed escrow into `Negotiation Court`, enforces vendor response windows, evaluates deliverable checks, and settles atomic 0%–100% payouts in `ProofPayEscrow.sol`. | Prevents unfair buyer chargebacks and seller walk-offs without centralized arbitrator custody. | **Dual-rule fairness**: mutual agreement requires identical splits; disagreements resolve deterministically by objective rule checks. | Implemented & Verified |
| **Contextual Per-Skill Reputation (`ReputationRegistry`)** | Computes category-scoped stats (verified deliveries, disputes, blocks, value-weighted scores) strictly from persisted Black Box events and records them without duplicates on-chain. | Surfaces authentic domain reliability per skill instead of manipulable 5-star reviews. | **Sybil-resistant value-weighted & counterparty-counted scoring** enforced in Solidity without duplicate evidence. | Implemented & Verified |
| **Field-Minimized Dataset Sharing (`/api/*/datasets`)** | Grants vendors scoped access to datasets with automatic CSV column / JSON key stripping (`fieldsAllowed` + `projectScopedPayload`), `SHA-256` fingerprinting, and instant payload wipe on revocation. | Lets a buyer's agent send spreadsheets to a cleaner agent while automatically withholding sensitive columns like `ssn`. | **Schema-enforced minimization at share time** + instant `scopedPayload` deletion across both human and A2A seller endpoints. | Implemented & Verified |
| **MSMED-Aligned 72h Payment Promise & Deliverable Checks** | Runs automated format, character-length, CSV column-width, and `SHA-256` integrity checks on submissions alongside a configurable `REVIEW_WINDOW_HOURS` auto-release timer. | Protects micro/SMB service sellers from silent buyer ghosting after genuine work delivery. | **Evidence-backed auto-release** paired with buyer rejection/revision protection before expiry. | Implemented & Verified |
| **Voice Guardian (`Gnani` + `OpenAI` + Offline Fallback)** | Natural-language voice and text chat assistant that converts plain requests into policy-validated agents and helper delegations. | Lowers agent policy authoring to a 10-second spoken prompt, with working voice & Hindi support. | **Deterministic offline parser fallback + strict CSP (`media-src 'self' blob:`)** and isolated Gnani key usage (voice only). | Implemented & Verified |
| **Hands-Off Job Orchestrator & Multi-Modal Inputs** | Turns one natural-language prompt (`"clean my customer data for 1000 rupees"`) into split sub-tasks (`splitJob`), spawns bounded helpers, classifies needed inputs (`file`, `https://` `link`, `brief`, or none), attaches `Order.input`, and tracks vendor completion. | Owners delegate full multi-step jobs without manual setup while ensuring vendors receive only the exact inputs they need. | **Tailored input classifier** (doesn't force a file upload for video/design/brief jobs) + clean helper budget preservation (`kept` balance stays untouched). | Implemented & Verified |
| **Hash-Chained Per-Order Buyer↔Vendor Chat** | Provides a private `Order.messages` thread on funded/active orders between owner and vendor while logging `MESSAGE_SENT` (`sha256(text)` + `length`) into the Black Box ledger. | Lets buyers clarify requirements or ask vendors questions directly on-order without leaking chats publicly. | **Cryptographically audited without exposing plaintext**: Black Box logs message hashes, while `/verify/[token]` scrubs private messages. | Implemented & Verified |
| **Marketplace Search, Demand Privacy & Seller Insights** | Synonym-aware marketplace search (`dedupe`, `video`, `design`, `summarize`, trust badges), relevance-first autonomous ranking with starter boost for new vendors, percentile-based price suggestions, and demand trend tracking. | Helps owners match the exact service faster while ensuring new sellers stay discoverable and sellers price competitively. | **Relevance-first + privacy floor on buyer demand**: new vendors get a starter boost and search terms stay hidden below 3 searches. | Implemented & Verified |
| **Temporary Pause/Resume & Emergency Kill Switch** | Non-destructive **Pause / Resume** freezes spend temporarily while **Kill switch** permanently revokes all active agents, cancels waiting negotiations, and logs audit reason. | Balances daily operational control with one-click panic containment during suspected prompt injection. | **Zero budget loss on temporary freeze** + account-wide atomic lock verified across UI and `MissionRegistry.sol`. | Implemented & Verified |
| **W3C Verifiable Credentials (`did:pkh`) & GST Tax Invoices** | Exports EIP-712 VC 2.0 credentials for agents and generates printable GST invoices (`CGST+SGST` / `IGST`, check-digit GSTIN validation) on settled orders. | Connects agent commerce cleanly to verifiable identity standards and Indian B2B tax compliance. | Ready-to-export **`did:pkh` Verifiable Credentials** alongside instant intra/inter-state GST breakdown. *(Offline invoice formatter)* | Implemented (Offline GST/VC) |
| **Security Vault (`AES-256-GCM`), Nonces & Bilingual UX (`EN / हिन्दी`)** | Encrypts server-stored agent keys with `AGENT_KEY_SECRET` (`AES-256-GCM`), stores single-use login nonces (`pp_used_nonces`) & PostgreSQL rate limits (`pp_rate_limits`), plus full `EN / हिन्दी` toggle & `/profile` export/delete. | Protects keys and endpoints at rest on multi-instance serverless deployments (Vercel + Neon). | **Fail-closed cryptography** + idempotent legacy key migration + full owner/vendor dual-role workflow on one wallet. | Implemented & Verified |
| **Time Machine & Digital Immune System** | Time Machine replays capsule limits & spend balances at past timestamps; Digital Immune System scores real blocked-attempt counters and blast radius. | Helps teams simulate *"what would policy X have allowed yesterday?"* and review anomaly alerts. | Completely transparent `SIMULATED` telemetry — **never alters or weakens deterministic Guardian enforcement**. | Simulated (Advisory / Replay) |
