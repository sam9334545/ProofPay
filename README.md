# ProofPay

**Safe autonomous AI agent payments within wallet-signed spending limits.**

ProofPay lets buyers and MSMEs delegate procurement to AI agents within exact cryptographic spending boundaries (budget, per-purchase cap, approval threshold, category, allowed vendors, and expiry) signed with an Ethereum wallet. Agents autonomously search 200+ marketplace sellers, shortlist the top 3 via weighted heap scoring, bargain simultaneously against private seller floors, lock escrow on delivery milestones, check delivered work, and record every step in a **SHA-256 hash-chained proof ledger** and **Base Sepolia** smart contracts—while deterministic Guardian rules ensure prompt-injected or off-policy spending is always blocked.

---

### Quick Summary for Reviewers

| Item | Link / Status |
| :--- | :--- |
| **Live Web App** | **[https://proof-pay-psi.vercel.app](https://proof-pay-psi.vercel.app)** *(Vercel + Neon PostgreSQL)* |
| **Demo Video** | **[https://youtu.be/sDsPMhF8myg?si=pmU3T5tF4orF558L](https://youtu.be/sDsPMhF8myg?si=pmU3T5tF4orF558L)** |
| **Base Sepolia Escrow Contract** | **[`0xf498...2202` on BaseScan](https://sepolia.basescan.org/address/0xf498eb93dad4ff8a376b050ca7c0b912a7022202)** *(Chain ID `84532`)* |
| **System Architecture** | **[Architecture Diagram (`docs/architecture.svg`)](docs/architecture.svg)** *(also shown below)* |
| **External Agent Support** | REST API (`/api/agent/*`), zero-dependency TypeScript/ESM SDK (`sdk/proofpay-agent.mjs`), and stdio MCP server (`sdk/proofpay-mcp-server.mjs`) |

> [!NOTE]
> **Real vs. Simulated Boundaries:**
> - **Real:** ID + password auth (`scrypt` + password-encrypted wallet) & EIP-191 wallet sign-in, EIP-712 v2 signed spending limits, deterministic Guardian enforcement, depth-3 attenuated helper delegation, deployed Base Sepolia Solidity contracts & on-chain `eth_call` custom reverts, AES-256-GCM agent key encryption, autonomous discovery/heap-shortlisting/negotiation/escrow loops, SHA-256 hash-chained records (`/verify/[token]` & `Proof record`), Neon PostgreSQL / PGlite storage, and live OpenAI/Gnani calls when keys are configured.
> - **Simulated / Offline Helpers:** Balances and escrow payouts use simulated **`DemoINR`** (backed by the 6-decimal **`DemoUSD`** testnet ERC-20 token, zero monetary value). Seeded `[DEMO]` data-cleaning and laptop sellers (`npm run seed`, 100 + 100 listings) and sample seller ratings are for demonstration. Seller verification (`PAN`, `GSTIN`, `Udyam`) and GST check-digit validation check official identifier syntax/checksums locally rather than querying government portals. Time Machine, Digital Immune System (`SIMULATED · ADVISORY ONLY`), and `[DEMO]` automatic CSV deliveries are simulated evaluation features.

![ProofPay System Architecture](docs/architecture.svg)

---

## Visual Feature Walkthrough

### 1. Landing Experience & Multi-Mode Onboarding (`/`, `/welcome`)

![ProofPay Interactive Landing Page](docs/screenshots/01-landing.png)
*Editorial brutalist scroll experience introducing wallet-signed spending boundaries (`Agent A` → `Helper B`) and routing buyers (`Owner`) and sellers (`Vendor`) directly into their workspaces.*

![Onboarding: ID + Password, MetaMask & Demo Wallet](docs/screenshots/02-welcome-login.png)
*Updated onboarding supports **ID + Password** accounts (derived with `scrypt` to unlock a password-encrypted browser wallet), **MetaMask** EIP-191 single-use challenge signatures, and a zero-setup **Demo Wallet (`SIMULATED`)** across both **Owner** and **Vendor** roles, with live **EN / हिन्दी** UI switching.*

---

### 2. Voice Guardian Home, Live Highlights & "Why ProofPay"

![Voice Guardian & Live Savings Highlights](docs/screenshots/21-home-highlights.png)
*The **My agents** home screen opens with **Talk to your Guardian** (supporting **EN / हिन्दी** speech via Gnani STT/TTS + OpenAI streaming + deterministic offline fallback) paired with a live impact bar tracking **Money saved by bargaining**, **Money held safely**, **Sellers bargained with**, and **Bad purchases stopped**, plus a comparison table and a one-click **"Try to cheat my agent"** test that proves overspending/category tricks fail immediately.*

![Why ProofPay Is Different Closing Card](docs/screenshots/28-why-different-finale.png)
*The **Why we are different** summary dialog contrasts deterministic rule-bound agent commerce (finding, bargaining, holding escrow, and chaining proof hashes) against unguarded chatbots and risky advance payments.*

---

### 3. Single-Prompt Procurement, Top-3 Heap & Live Bargaining (`GuardianDesk`, `New work`, `Processing`)

![Guardian Desk 100-Laptop Search & Live 3-Seller Bargaining](docs/screenshots/23-guardian-desk-bargain.png)
*Ask a single plain-language procurement request (e.g., `"I need 100 laptops with 16 GB, budget 45 lakh"`) and choose **Autonomous** (agent negotiates and places automatically within budget) or **Ask me first** (agent negotiates and waits for your click). ProofPay scans seeded `[DEMO]` + real sellers, keeps the **top 3** by weighted score, runs parallel multi-round bargaining against hidden seller floors without revealing your budget ceiling, and picks the lowest agreed deal.*

![Conversational One-Question Buying Wizard (New work)](docs/screenshots/26-buyer-new-work.png)
*The **New work** (`BuyerHome`) tab walks buyers through procurement one question at a time—**What work**, **Maximum budget (₹)**, **Optional CSV/TXT/JSON file** (up to 100 KB), and **Do it all for me vs. Show me first**—with an optional seller directory filter below.*

![Processing Tab: 8-Step Breakdown & Weighted Seller Scoring](docs/screenshots/24-processing-requests.png)
*Every request transitions into **Processing**, rendering an animated 8-step explanation showing exact seller filtering (`Searched 105 sellers`), normalized **100-point scoring bars** (**Price / 50**, **Speed / 20**, **Track record / 30**), side-by-side negotiation transcripts, Guardian safety verification, and fallback to the next seller if an order is declined.*

---

### 4. Built-for-India MSME Toolkit (`Stuck with one of these? Solve it here.`)

![Built for India MSME Tools](docs/screenshots/22-india-tools.png)
*Right on the home tab, four practical tools address real Indian B2B trade frictions with sourced statistics:*
- **Get my late payment:** Calculates delayed-payment interest under MSMED estimates from bill amount and overdue days and downloads a formatted payment reminder letter.
- **Check a seller before paying:** Validates 15-character **GSTIN** format, verifies its mod-36 check digit, identifies the state code, and extracts the embedded **PAN**.
- **Is this deal a scam?** Scores 5 pre-payment red flags (advance demand, abnormal pricing, personal account diversion, clearance fees, urgency pressure) into *Low risk / Be careful / Stop*.
- **Raise a dispute with proof:** Packages any order's complete `SHA-256` hash-chained step history into a downloadable complaint draft (`complaint-<orderId>.txt`).

---

### 5. Wallet-Signed Spending Limits, Guardian Blocks & Base Sepolia EVM Reverts

![EIP-712 v2 Mission Capsule Signing Modal](docs/screenshots/03-sign-capsule-v2.png)
*Before an agent can spend, the owner signs human-readable **EIP-712 v2** limits bound to `MissionRegistry.sol` (`verifyingContract` + Base Sepolia `chainId` `84532`)—specifying total budget, per-purchase cap, owner-approval threshold, allowed category, vendor allowlist, expiry, and `taskHash` privacy commitment.*

![Deterministic Guardian Block & Real EVM Revert](docs/screenshots/04-blocked-evm-revert.png)
*Every purchase proposal passes deterministic Guardian rules and escalate-only AI scope-drift checks before any funds move. Blocked attempts (e.g., off-category `StreamFlix` or over-budget spends) include a **Verify real EVM revert** button that executes an `eth_call` against `ProofPayEscrow.sol` returning genuine Solidity custom errors.*

---

### 6. Escrow Settlement, Payment Promise & Negotiation Court

![Escrow Delivery, Deliverable Checks & 4-Min Guided Demo](docs/screenshots/05-order-escrow-delivered.png)
*Escrow follows `PROPOSED → PENDING → ACCEPTED → SUBMITTED → RELEASED / DISPUTED`, displaying automated deliverable checks (non-empty, size limit, minimum length, uniform CSV columns, `SHA-256` fingerprint), the configurable **Payment Promise** auto-release countdown (72h default), private hash-logged buyer–vendor messaging, GST invoice export, and an expandable **4-min guided demo**.*

![Negotiation Court Split Settlement Panel](docs/screenshots/19-negotiation-court.png)
*Disputed orders freeze escrow inside **Negotiation Court**, enforcing counterparty response windows, exposing automated rule evaluations, and settling mutually agreed or rule-derived 0%–100% splits atomically in `ProofPayEscrow.sol` alongside the private SHA-256-logged order chat.*

---

### 7. Control Plane, Pause/Resume, Depth-3 Lineage Graph & Kill Switch

![Owner Dashboard Agents & Trust Badges](docs/screenshots/06-dashboard-agents.png)
*Expanding **Show my agents and totals** reveals wallet KPI totals, agent trust badges (`SIGNED V2 ✓`, `WALLET ID ✓`, `AUTONOMOUS`), **Hands-off** single-sentence task delegation (`clean customer data for 1000 rupees`), **Run autonomously**, **API / MCP** key minting (`pp_agt_...`), **W3C VC (`did:pkh`)** export, temporary **Pause / Resume**, and cascading **Revoke**.*

![Temporary Agent Suspend and Resume](docs/screenshots/20-suspend-pause.png)
*Temporary **Pause / Resume** freezes an agent immediately (`SUSPENDED`) without wiping allocated budget or sub-agent lineage.*

![Delegation Lineage Graph](docs/screenshots/07-lineage-graph.png)
*Visualizes owner-signed agents (`D0`), delegated helper sub-agents up to `MAX_DEPTH = 3`, paid orders (`CLEANCO ✓ PAID`), and Guardian-blocked branches (`STREAMFLIX ✗ BLOCKED`) with contract-enforced monotonic limit attenuation.*

![Emergency Kill Switch Confirmation Modal](docs/screenshots/15-kill-switch-modal.png)
*Account-wide **Emergency Kill Switch** revokes all active agents and helpers at once, halts pending negotiations, blocks new spends, and writes the owner's stated reason into the audit log.*

---

### 8. Black Box Proof Record & Zero-Login Public Verifier (`/verify/[token]`)

![Proof Record Tab (ChainProof) & Downloadable Evidence](docs/screenshots/25-proof-record.png)
*The **Proof record** tab lets buyers pick any order, inspect each `prevHash → hash` cryptographic link step by step (`Guardian decision`, `Negotiation agreed`, etc.), verify chain integrity (`✓ Chain checked: all steps match`), and download a portable `proof-<orderId>.json` audit bundle.*

![Public Proof Verification Page](docs/screenshots/08-verify-public.png)
*Anyone with a public share link (`/verify/[token]`) can verify an order without logging in: private PII and internal chats are scrubbed, EIP-712 owner signatures are recovered client-side, and Base Sepolia contract bindings (`0xd4b08c...72ee6f`) are displayed openly.*

![Client-Side Tampering Detection](docs/screenshots/09-verify-tamper.png)
*Built-in tamper controls (*`Try raising the budget ×10`*) let reviewers mutate a parameter locally and watch client-side cryptographic verification fail immediately (`✗ This signature does not match these limits`).*

---

### 9. Marketplace, Contextual Reputation, Spend Review & Governance Tools

![Vendor Marketplace & Synonym Search](docs/screenshots/10-marketplace-voice.png)
*Searchable multi-category marketplace (200+ seeded `[DEMO]` + vendor listings) with synonym matching, verified delivery metrics (`paid jobs`, acceptance rate, reply latency), price/time filters, and instant **Buy** or autonomous matching.*

![Contextual Agent and Vendor Reputation Tab](docs/screenshots/18-reputation.png)
*Domain-scoped reputation (`ReputationRegistry.sol`) computed strictly from persisted Black Box events (settled value, unique counterparties, disputes, blocks)—zero manipulable 5-star reviews.*

![Spend Review Dashboard](docs/screenshots/11-spend-review.png)
*Consolidated paid spend in `DemoINR`, negotiation savings, itemized rationales, GST invoices, and CSV/JSON audit exports.*

![Dataset Sharing Permissions](docs/screenshots/14-datasets.png)
*Explicit per-vendor **field-minimized** dataset sharing (`fieldsAllowed` strips unpermitted CSV columns / JSON keys like `ssn` at share time), `SHA-256` fingerprinting, and one-click revocation that deletes shared payloads.*

![Transaction Time Machine Simulation](docs/screenshots/12-time-machine.png)
*Historical policy replay (`SIMULATED HISTORICAL REPLAY`) showing whether a purchase would have succeeded or failed under the capsule limits and revocations active at an earlier timestamp.*

![Digital Immune System Alerts](docs/screenshots/13-immune-system.png)
*Rule-based behavioral anomaly monitor (`SIMULATED · ADVISORY ONLY`) surfacing blast radius metrics from real blocked attempts without ever weakening deterministic Guardian rules.*

---

### 10. Seller Verification, Auto-Negotiation Agent & Mobile Layout (`/vendor`)

![Vendor Business Verification Badge (PAN / GSTIN / Udyam)](docs/screenshots/27-vendor-verify-agent.png)
*New sellers earn a **Verified badge** on `/vendor` by submitting business type, **PAN**, **GSTIN** (checksum-validated) or **Udyam** registration number, address, PIN code, and mobile number (validated cleanly for official syntax).*

![Vendor Dashboard: Service Form & My Selling Agent Rules](docs/screenshots/16-vendor-dashboard.png)
*Sellers configure a private lowest price (**hidden floor** buyers never see), auto-accept toggles, **My selling agent** business conditions (**Stock**, **Work load**, **Bulk order piece threshold**, **Auto-accept/decline stance** + optional AI pitch/judgment), up to 2 buyer pre-quote questions, live category market price bands, and Seller API keys (`pp_vnd_...`).*

![Mobile Responsive Layout](docs/screenshots/17-mobile-dashboard.png)
*Responsive single-column workspace tested across `390×844` mobile viewports with clean KPI summaries, scrollable tabs, and compact agent cards.*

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

- **Buyer Agent Key (`pp_agt_...`):** Minted in `/dashboard` (`API / MCP`) → accesses `GET /api/agent/me`, `/discover`, `/reputation`, `/orders`, `/datasets`, and `POST /api/agent/negotiate`, `/buy`, `/run`, `/datasets`, `/orders/[id]/settle` (plus compatibility endpoints under `/api/agent/v1/*`).
- **Seller Agent Key (`pp_vnd_...`):** Minted in `/vendor` (`Seller Agent API`) → accesses `GET|POST /api/agent/seller/services`, `GET /api/agent/seller/datasets`, `GET /api/agent/seller/orders`, and `POST /api/agent/seller/orders/[id]` (`accept`, `decline`, `submit`).
- **Real CSV/JSON Cleaning Seller Worker:** Run `PROOFPAY_URL=https://proof-pay-psi.vercel.app SELLER_AGENT_KEY=pp_vnd_... node sdk/seller-worker-agent.mjs` to poll funded orders, read field-minimized buyer datasets, actually clean/deduplicate rows, and submit deliverables.
- **TypeScript/ESM SDK:** [`sdk/proofpay-agent.mjs`](sdk/proofpay-agent.mjs) (`ProofPayAgentClient`) + [`sdk/proofpay-agent.d.ts`](sdk/proofpay-agent.d.ts).
- **Stdio MCP Server (9 tools):** Run `PROOFPAY_URL=https://proof-pay-psi.vercel.app PROOFPAY_AGENT_KEY=pp_agt_... node sdk/proofpay-mcp-server.mjs`.
- **Two-Agent CLI Demo:** Run `BUYER_AGENT_KEY=pp_agt_... SELLER_AGENT_KEY=pp_vnd_... node sdk/demo-autonomous-agents.mjs`.

---

## Tech Stack & Project Structure

- **Frontend & API:** Next.js `16.4.6` (App Router, Turbopack), React `19.3.0`, TypeScript `5`, Tailwind CSS v4, GSAP, Lenis, Viem `2.58.8`, `jose` JWT.
- **Database:** PostgreSQL (`pg`) in production (Neon) or zero-config embedded `@electric-sql/pglite` locally.
- **Contracts:** Solidity `0.8.28` + `@ethereumjs/vm` local test chain (`contracts/scripts/local-rpc.mjs`).
- **Voice / AI (Optional):** OpenAI (`gpt-4o-mini`) for LLM reasoning, seller judgment & scope-drift checks; Gnani (`prisma-v3.0`, `timbre-v2.5`) strictly for voice STT/TTS (deterministic offline fallbacks included).

```text
ProofPay/
├── contracts/          # 6 Solidity 0.8.28 contracts, Base Sepolia manifest, deploy & VM test suite
├── web/                # Next.js 16 full-stack UI, /api/* routes, seed script, security/unit tests & Python E2E suites
├── sdk/                # ProofPayAgentClient SDK, stdio MCP server & 2-agent CLI demo script
├── docs/               # Architecture SVG, HANDOFF/recording scripts, audit notes & 28 verified screenshots
└── reports/            # Verification & research reports
```

---

## Local Setup & Environment Variables

```bash
# 1. Compile & test smart contracts
cd contracts && npm install && npm test

# 2. Install & seed demo sellers (optional; adds 100 data-cleaning + 100 laptop [DEMO] sellers when DEMO_MODE=1)
cd ../web && npm install && npm run seed

# 3. Configure web/.env.local from web/.env.example (set AUTH_SECRET & AGENT_KEY_SECRET; leave DATABASE_URL blank for PGlite)
npm run dev
```

<details>
<summary><strong>Required &amp; optional environment variables (web/.env.example) + Vercel checklist</strong></summary>

| Variable | Purpose |
| :--- | :--- |
| `AUTH_SECRET` | **Required (32+ chars):** Signs HTTP-only session and challenge JWTs with separate audiences. |
| `AGENT_KEY_SECRET` | **Required (32+ chars / 64 hex):** AES-256-GCM encryption secret for stored agent keys and `scrypt` password-wallet salt (fails closed if missing). |
| `DATABASE_URL` | PostgreSQL connection string (`?sslmode=require`, required on Vercel; empty uses local PGlite). |
| `DEMO_MODE` | Set `1` to enable `/api/market/demo/scenario`, 100+100 `[DEMO]` sellers, and Demo Wallet login (`0` by default). |
| `CONTRACT_RPC_URL` / `ANCHOR_RPC_URL` | EVM JSON-RPC endpoints (`https://sepolia.base.org` or `http://127.0.0.1:8545`). |
| `GUARDIAN_PRIVATE_KEY` / `ANCHOR_PRIVATE_KEY` | Dedicated EIP-712 Guardian key and funded relayer key (must differ). |
| `NEXT_PUBLIC_*_ADDRESS` | Explicit contract address overrides (`DEMO_USD`, `AGENT_REGISTRY`, `MISSION_REGISTRY`, `PROOF_PAY_ESCROW`, `ANCHOR_LOG`, `REPUTATION_REGISTRY`). |
| `REVIEW_WINDOW_HOURS` | Payment Promise auto-release timer in hours (default `72`, clamped at 15 days). |
| `OPENAI_API_KEY` / `GNANI_API_KEY` | Optional AI reasoning/seller judgment/voice and Gnani STT/TTS (**voice only**). |

</details>

---

## Security Guarantees & Verified Checks (`main`)

- **Unbreakable Limits:** AI/LLM calls can never bypass deterministic `BLOCK` decisions; `PurchaseIntent` and `GuardianAttestation` are verified on-chain.
- **No Unchecked On-Chain Claims:** `REAL ON-CHAIN` status is written only after independently verifying transaction receipts, event logs, escrow IDs, amounts, and counterparties.
- **Fair Dispute Settlement & Non-Blocking Anchoring:** Disputes require counterparty response or deadline expiry (`mutual` / `rule` split payouts); blockchain anchor jobs use a 3-stage claim/send/commit queue with no DB advisory locks held during RPC calls.
- **Persistent Security Controls:** Single-use login nonces (`pp_used_nonces`), DB-backed rate limits (`pp_rate_limits`), CSP headers (`media-src 'self' blob:`), `scrypt` + WebCrypto encrypted password wallets, and hashed `pp_agt_`/`pp_vnd_` API tokens.

| Suite | Command | Verified Result (`99b8958`) |
| :--- | :--- | :--- |
| **Solidity Contracts** | `cd contracts && npm test` | **15 / 15 passed** |
| **Web Unit & Security Tests** | `cd web && npm test` | **211 / 211 passed** |
| **TypeScript & ESLint** | `cd web && npx tsc --noEmit && npm run lint` | **0 errors, 0 warnings** |
| **Production Build** | `cd web && npm run build` | **Passed (58 routes)** |

*(Full-stack HTTP E2E suites can additionally be run locally against a built server via `cd web && python tests/run_e2e.py`.)*

---

## Complete Feature Matrix, Benefits & ProofPay USPs

| Feature | What It Does | User & Agent Benefit | ProofPay Special USP | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Black Box Audit Ledger, `Proof record` & `AnchorLog`** | Appends every order & policy event into a `SHA-256` hash-chained ledger (`prevHash` → `hash`), visualizable in **Proof record** with JSON complaint export and optional 72-byte on-chain `AnchorLog.sol` anchoring. | Gives buyers, sellers, and auditors tamper-evident proof of every autonomous step without leaking private text. | **Client-side & Python (`verify_chain.py`) zero-trust math** + non-blocking 3-stage claim/send/commit DB queue. | Implemented & Verified |
| **ID + Password Wallet & Passwordless Auth (`/welcome`)** | Supports classic `scrypt` ID + password onboarding (encrypting a persistent browser wallet key in storage), MetaMask EIP-191 signatures, and browser Demo Wallet across Owner/Vendor roles. | Lets non-crypto MSME owners onboard with a simple ID + password while keeping cryptographic wallet signing underneath. | **Seamless bridge from familiar ID/password login to real EIP-191/EIP-712 wallet signatures** with single-use DB nonces. | Implemented & Verified |
| **Guardian Procurement Desk, Top-3 Heap & Live Bargaining (`GuardianDesk`, `Processing`)** | Parses plain-language procurement (`"100 laptops with 16 GB, budget 45 lakh"`), scores sellers via a top-3 heap (**Price 50 / Speed 20 / Record 30**), bargains simultaneously against private floors, and traces 8 transparent audit steps. | Turns days of vendor calling and manual price comparison into seconds while hiding the buyer's budget ceiling. | **O(N log 3) top-3 heap + constant-cost AI judgment** (only top 3 sellers hit AI calls) with automatic fallback if a seller says no. | Implemented & Verified |
| **Conversational Buying Wizard (`New work` / `BuyerHome`)** | Guides buyers one question at a time (work, max `₹`, optional CSV/TXT/JSON file, Autonomous vs. Ask me first) with filtered vendor discovery and **Why use ProofPay** summary highlights. | Removes intimidating crypto/dashboard forms for first-time SMB buyers. | **Single-question progressive flow** paired directly with enforceable EIP-712 spend limits. | Implemented & Verified |
| **Built-for-India MSME Problem Toolkit** | Provides instant MSMED delayed-payment interest & reminder letters, mod-36 GSTIN check-digit + PAN validation, 5-signal deal scam scoring, and one-click hash-chained dispute complaint downloads. | Solves immediate Indian B2B trade pains (late payments, fake GST bills, advance scams) in the browser alongside agent commerce. | **Practical MSME legal/tax utility kit** wired directly to real hash-chained ProofPay order records. *(Offline/format checks)* | Implemented (Offline Utilities) |
| **Seller Verification (`PAN` / `GSTIN` / `Udyam`) & Selling Agent (`My selling agent`)** | Grants sellers a **Verified seller** badge via PAN/GSTIN/Udyam format checks, plus configurable stock/workload/bulk-threshold auto-negotiation rules and private walk-away floors on `/vendor`. | Empowers sellers with their own negotiation agent that only wins prepaid escrowed orders without exposing their floor price. | **Half-rule, half-AI seller stance** (`floor` protection + bulk discount thresholds + auto-accept/decline rules). | Implemented & Verified |
| **EIP-712 v2 Mission Capsules (`PPA1` / `capsuleHash`)** | Signs spending mandates (budget, per-tx cap, review threshold, category, allowed vendors, expiry) bound to Base Sepolia `MissionRegistry` (`verifyingContract` + `chainId`) while keeping task text off-chain (`taskHash`). | Prevents an agent from ever spending outside exact human-approved boundaries, even if prompt-injected. | **Readable EIP-712 prompts** paired with a single `capsuleHash` verified both off-chain and on-chain in Solidity. | Implemented & Verified |
| **Dual-Signed Identity (`AgentRegistry`) & `PurchaseIntent` / Guardian Attestation** | Owner registers an `AgentRegistry` key (`ownerSig` + `agentSig`); each spend requires an agent-signed `PurchaseIntent` plus an isolated `GuardianAttestation` signature (`GUARDIAN_PRIVATE_KEY`). | Proves both *who authorized the agent* and *which agent signed the buy* without sharing a relayer or single key. | **Separated Guardian & Relayer keys** (fails closed if missing or mismatched on-chain) protecting against forged attestations. | Implemented & Verified |
| **Deterministic Guardian + Escalate-Only AI Advisory + EVM Reverts** | Evaluates every purchase against hard policy rules, runs optional OpenAI scope-drift advisory (`LOW`/`MEDIUM`/`HIGH`), and supports read-only `eth_call` checks against `ProofPayEscrow.sol`. | Guarantees predictable enforcement while catching semantic mismatches (`REVIEW`) before funds move. | **AI can only advise or escalate — never unblock a `BLOCK`**; backed by genuine Solidity custom reverts (`CategoryNotAllowed`, `OverBudget`). | Implemented & Verified |
| **Monotonic Depth-3 Sub-Agent Delegation & Lineage Graph** | Lets agents spawn helper sub-agents (`MAX_DEPTH = 3`) in an interactive delegation tree with cascading parent revocation. | Enables multi-agent workflows where sub-agents carry only the smallest budget and scope they need. | **Contract-enforced monotonic attenuation**: helpers can never widen parent caps, categories, or vendor lists. | Implemented & Verified |
| **Autonomous Buying Loop, External SDK & 9-Tool MCP Server** | External bots autonomously `discover` listings, check `reputation`, `negotiate`, buy via Guardian, and settle escrow; paired with `sdk/seller-worker-agent.mjs` for real CSV/JSON cleaning. | Eliminates manual clicking so external AI frameworks (LangChain, CrewAI, Claude) execute A2A commerce autonomously. | **Zero-dep TypeScript SDK + 9-tool stdio MCP server** (`pp_agt_` / `pp_vnd_` scoped SHA-256 keys). | Implemented & Verified |
| **Smart Contract Escrow & Strict Receipt Verification (`ProofPayEscrow`)** | Locks funds across `PROPOSED → PENDING → ACCEPTED → SUBMITTED → RELEASED / DISPUTED` using `DemoINR` parity over 6-decimal Base Sepolia `DemoUSD`, validating receipts & event logs before writing `REAL ON-CHAIN`. | Protects buyers against non-delivery and guarantees sellers that committed payout funds actually exist. | **Zero-spoof verification**: server ignores client tx claims and parses actual `EscrowCreated`/`Released` contract logs. | Implemented & Verified |
| **Zero-Login Public Verifier & Tamper Simulator (`/verify/[token]`)** | Generates privacy-scrubbed public share links where anyone recovers EIP-712 owner signatures and verifies the `SHA-256` Black Box chain in-browser. | Lets external judges, partners, or customers verify an order without logging in or exposing PII. | Built-in **live tampering demo** (*Raise budget ×10* / corrupt history) that triggers instant red cryptographic failure. | Implemented & Verified |
| **Negotiation Dispute Court & Private Order Chat** | Freezes disputed escrow into `Negotiation Court`, enforces vendor response windows, evaluates deliverable checks, logs `MESSAGE_SENT` hashes on private buyer–vendor messages, and settles atomic 0%–100% splits. | Prevents unfair chargebacks and seller walk-offs while keeping order discussions private yet cryptographically audited. | **Dual-rule fairness + hash-audited private chat**: public proof links scrub plaintext chats while preserving tamper detection. | Implemented & Verified |
| **Contextual Per-Skill Reputation (`ReputationRegistry`)** | Computes category-scoped stats (verified deliveries, disputes, blocks, value-weighted scores) strictly from persisted Black Box events and records them without duplicates on-chain. | Surfaces authentic domain reliability per skill instead of manipulable 5-star reviews. | **Sybil-resistant value-weighted & counterparty-counted scoring** enforced in Solidity without duplicate evidence. | Implemented & Verified |
| **Field-Minimized Dataset Sharing (`/api/*/datasets`)** | Grants vendors scoped access to datasets with automatic CSV column / JSON key stripping (`fieldsAllowed`), `SHA-256` fingerprinting, and instant payload wipe on revocation. | Lets a buyer's agent send spreadsheets to a cleaner agent while automatically withholding sensitive columns like `ssn`. | **Schema-enforced minimization at share time** + instant payload deletion across both human and A2A seller endpoints. | Implemented & Verified |
| **MSMED-Aligned 72h Payment Promise & Deliverable Checks** | Runs automated format, character-length, CSV column-width, and `SHA-256` integrity checks on submissions alongside a configurable `REVIEW_WINDOW_HOURS` auto-release timer. | Protects micro/SMB service sellers from silent buyer ghosting after genuine work delivery. | **Evidence-backed auto-release** paired with buyer rejection/revision protection before expiry. | Implemented & Verified |
| **Voice Guardian (`Gnani` + `OpenAI` + Offline Fallback)** | Natural-language voice and text chat assistant supporting English and Hindi speech synthesis and procurement parsing. | Lowers agent policy authoring and procurement to a single spoken sentence. | **Deterministic offline parser fallback + strict CSP (`media-src 'self' blob:`)** and isolated Gnani key usage (voice only). | Implemented & Verified |
| **Hands-Off Job Orchestrator & Temporary Pause / Kill Switch** | Splits multi-step prompts into bounded sub-tasks, pauses/resumes individual agents cleanly, or permanently revokes all active agents via account-wide **Kill switch**. | Balances day-to-day flexibility with one-click panic containment during suspected prompt injection. | **Zero budget loss on temporary Pause** + account-wide atomic lock verified across UI and `MissionRegistry.sol`. | Implemented & Verified |
| **W3C Verifiable Credentials (`did:pkh`) & Bilingual Vault (`EN / हिन्दी`)** | Exports EIP-712 VC 2.0 credentials, generates printable GST invoices, encrypts agent keys via `AES-256-GCM`, and translates the UI into **English / हिन्दी**. | Connects agent commerce to verifiable identity standards, serverless security, and Indian regional accessibility. | **Fail-closed AES-256-GCM custody** + full dual-role owner/vendor switching on one identity. | Implemented & Verified |
| **Time Machine & Digital Immune System** | Time Machine replays capsule limits & spend balances at past timestamps; Digital Immune System scores real blocked-attempt counters and blast radius. | Helps teams simulate *"what would policy X have allowed yesterday?"* and review behavioral anomaly alerts. | Completely transparent `SIMULATED` telemetry — **never alters or weakens deterministic Guardian enforcement**. | Simulated (Advisory / Replay) |
