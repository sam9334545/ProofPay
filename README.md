# ProofPay

**Cryptographically constrained payment infrastructure for autonomous AI agents.**

ProofPay lets an organisation create AI agents with scoped spending budgets, sign exact **EIP-712 v2 Mission Capsules** with an owner wallet, delegate constrained budgets down a depth-limited agent hierarchy, enforce policies both in a deterministic **Guardian** engine and on-chain in Solidity smart contracts, settle purchases through **Escrow** with deliverable checks, and publish tamper-evident **hash-chained audit receipts** that anyone can verify independently in a browser or CLI script.

> [!IMPORTANT]
> **Simulated vs. Real Guarantees:**
> - **Simulated:** Token balances, escrow accounting (`DemoINR` display currency backed by the 6-decimal `DemoUSD` ERC-20 test token), the Digital Immune System anomaly detector (`SIMULATED · ADVISORY ONLY`), Time Machine historical replay, offline GSTIN check-digit invoices (`GET /api/market/orders/:id/invoice`, non-statutory / no IRN), and local EVM JSON-RPC (`http://127.0.0.1:8545`) when run without live Base Sepolia deployment. Test tokens have zero real-world monetary value.
> - **Real:** EIP-712 typed-data signatures (`MissionCapsule` v2, `PurchaseIntent`, `GuardianAttestation`, `AgentRegistration`), audience-separated JWT auth (`pp_challenge` vs. `pp_session`), deterministic Guardian policy enforcement, Solidity contract reverts (`MissionRegistry`, `ProofPayEscrow`, `AgentRegistry`, `AnchorLog`, `ReputationRegistry`), SHA-256 hash-chained activity logs, client-side cryptographic verification on `/verify/[token]`, and PostgreSQL/PGlite persistence.

![ProofPay Interactive 3D Landing Page](docs/screenshots/01-landing.png)

*Editorial 3D scroll experience (`/`) pairing a signed `mission-capsule.json` preview with an animated Guardian delegation tree (`Agent A` → `Helper B`), vertical depth rail navigation, and session-aware routing to Owner/Vendor workspaces. (Historical screenshots below capture the earlier `DemoUSD` label prior to the `DemoINR` / India-first localization update.)*

---

## Table of Contents

1. [Visual Feature Walkthrough (Live Screenshots)](#visual-feature-walkthrough)
2. [Why ProofPay?](#why-proofpay)
3. [Key Features Summary](#key-features-summary)
4. [System Architecture & Sequence Flows](#system-architecture)
5. [Tech Stack](#tech-stack)
6. [Project Structure](#project-structure)
7. [Local Setup & Environment Variables](#local-setup--environment-variables)
8. [Smart Contracts](#smart-contracts)
9. [API Reference](#api-reference)
10. [Security Model & Invariants](#security-model--invariants)
11. [Testing & Verification Results](#testing--verification-results)
12. [Current Status, Limitations & Manual MetaMask Guide](#current-status-limitations--manual-metamask-guide)
13. [Roadmap & Contributing](#roadmap--contributing)
14. [License](#license)

---

## Visual Feature Walkthrough

All screenshots below were captured live from ProofPay running at `http://localhost:3000` against the local EVM JSON-RPC node (`http://127.0.0.1:8545`, Chain ID `84532`), demonstrating every user workflow end to end.

---

### 1. Passwordless Wallet Authentication & Multi-Role Onboarding (`/welcome`)

![Passwordless Wallet Authentication & Multi-Role Onboarding](docs/screenshots/02-welcome-login.png)

Authentication uses cryptographic wallet signatures instead of passwords, supporting both browser extensions (MetaMask via EIP-1193) and an explicit browser-local **Demo Wallet (`SIMULATED`)** for rapid evaluation without risking real funds.
- **How it works:** `/api/auth/challenge` issues a single-use cryptographic challenge nonce tied to the wallet address and requested role (`owner` or `vendor`). `/api/auth/verify` verifies the signed personal message with Viem and issues an HMAC-signed HTTP-only JWT cookie (`pp_session` via `jose`).
- **Dual-Persona Wallet:** The same wallet address can act as both an **Owner** (buying services with agents) and a **Vendor** (publishing services and fulfilling escrows) with isolated profile states via `/api/auth/switch` (`RoleSwitch`).

---

### 2. EIP-712 v2 Mission Capsules & Dual-Signed Agent Identities

![EIP-712 v2 Mission Capsule Signing Modal](docs/screenshots/03-sign-capsule-v2.png)

An autonomous agent cannot spend a single cent until its human owner signs an **EIP-712 v2 Mission Capsule** specifying exact, immutable authority bounds.
- **How it works:** `/api/market/agents/[id]/register` and `/api/market/agents/[id]/sign` build typed data bound to `domainV2(verifyingContract)` (`ProofPay`, version `"2"`, `chainId: 84532`, `verifyingContract: MissionRegistry`). The signed struct includes `owner`, `agentId`, deterministic `agentWallet`, `category`, `budgetCents`, `perTxCapCents`, `reviewAboveCents`, `allowedVendors`, `expiresAt`, `parentCapsuleHash`, `delegationAllowed`, a random anti-replay `nonce`, and `capsuleHash` (keeping raw private task text off-chain).
- **Live Balances & Modal UX:** Before clicking **Register wallet & sign v2 limits**, the modal (`SignCapsule`) presents a plain-English summary alongside every raw EIP-712 field, queries `/api/market/contracts?agentWallet=...` to display independent on-chain `DemoINR` balances for both **Your wallet** and **Agent wallet** (or explicit unavailability errors without `0` fallbacks), adds `Full`/`Hide` and `Copy` controls, and locks background page scroll natively while open. Clicking sign registers the dual-signed (`ownerSig` + `agentSig`) identity on `AgentRegistry.sol` and records the Mission Capsule in `MissionRegistry.sol`.

---

### 3. Deterministic Guardian Engine, AI Scope-Drift Advisory & On-Chain EVM Reverts

![Deterministic Guardian Block & Real EVM Revert](docs/screenshots/04-blocked-evm-revert.png)

Every proposed purchase passes through a defense-in-depth gate before escrow funds are locked: off-chain deterministic policy validation (`guardianCheck`), optional escalate-only AI scope-drift classification (`scope-drift-ai.ts`), and independent smart contract verification (`MissionRegistry` + `ProofPayEscrow`).
- **How it works:** In the screenshot above, **Helper B** (`DATA_PROCESSING` mandate) attempts a prompt-injected purchase of **4K Streaming Team Bundle** (`Entertainment`, `1,500 DemoUSD`) from StreamFlix. The Guardian immediately marks the order `BLOCKED BY GUARDIAN` with an explicit rule failure and logs the attempt in the SHA-256 audit chain. Clicking **Verify real EVM revert** calls `/api/market/contracts` (`action: "simulate_revert"`), executing an actual `eth_call` against the EVM node using the agent's signed `PurchaseIntent` and Guardian `GuardianAttestation`—returning **`REAL EVM REVERT (local-evm): CategoryNotAllowed`**.
- **Strict AI Invariant:** Even when `OPENAI_API_KEY` is configured (`gpt-4o-mini`), `applyScopeDriftAdvisory()` may only escalate `APPROVE` → `REVIEW`/`BLOCK` or `REVIEW` → `BLOCK`. It can **never** weaken a deterministic `BLOCK`.

---

### 4. Escrow State Machine, Deliverable Checks & 4-Minute Guided Demo (`Acme Scenario`)

![Escrow Delivery, Verification & 4-Min Guided Demo](docs/screenshots/05-order-escrow-delivered.png)

Money moves strictly through an explicit, state-checked escrow pipeline (`PROPOSED` → `PENDING` → `ACCEPTED` → `SUBMITTED` → `RELEASED`, or failure states `BLOCKED`, `DISPUTED`, `SPLIT_SETTLED`, `DECLINED`, `CANCELLED`, `REJECTED`, `EXPIRED`, `REFUNDED`).
- **How it works:** Inside `/dashboard`, clicking **4-min guided demo** (`GuidedDemo`) walks owners through all 7 end-to-end steps while keeping every money-moving control strictly manual (signing agents, revoking helpers, locking escrow, inspecting deliverables, releasing payouts, and anchoring proofs).
- **Delivery Verification:** When CleanCo delivers `Q3 Customer Dataset Cleaning` (`1,400 DemoUSD`), the UI runs structural format/size checks (`SHA-256` hash + character count + format criteria) while requiring the human owner to review the preview and explicitly click **Release 1,400 DemoUSD to CleanCo**.

---

### 5. Owner Control Plane, Agent Hierarchy & Cryptographic Trust Badges

![Owner Dashboard Agents & Trust Badges](docs/screenshots/06-dashboard-agents.png)

The **My agents** workspace tracks live budget allocation (`Total budget`, `Given to helpers`, `Spent on orders`, `Still free`), delegation depth (`D0` root vs. `D1..D3` helpers), expiration timers, and real-time cryptographic status badges alongside `Export W3C VC`, `Pause`, and cascading `Revoke` controls.
- **How it works:** Each agent card in `AgentTree` surfaces verifiable badges tied directly to database and contract state:
  - **`ACTIVE` / `SUSPENDED` / `REVOKED` / `EXPIRED`** lifecycle status.
  - **`SIGNED V2 ✓`** confirming a valid `verifyingContract`-bound EIP-712 Mission Capsule (legacy v1 capsules are explicitly flagged `Legacy v1 · Re-sign v2`).
  - **`WALLET ID ✓`** confirming dual-signed registration in `AgentRegistry.sol`.
  - **`ON-CHAIN ✓`** confirming the capsule is registered inside `MissionRegistry.sol`.
  - **`AUTONOMOUS`** vs. **`ASK OWNER`** mode plus per-tx caps and remaining spend bars.

---

### 6. Interactive Delegation Lineage Graph & Attenuation Visualization

![Delegation Lineage Graph](docs/screenshots/07-lineage-graph.png)

Toggling from **List** to **Map** renders `LineageMap` (`web/lib/lineage.ts` + `lineage-map.tsx`), a structured SVG graph mapping parent-to-child spending delegation, remaining budgets, blocked attempts, and cascading revocations.
- **How it works:** `validateDelegationRules()` enforces monotonic attenuation up to `MAX_DEPTH = 3`: a helper cannot exceed its parent's remaining balance, expiration timestamp, allowed category, per-tx cap, or approval threshold (`reviewAbove`), and must stay inside a subset of the parent's allowed vendor wallets.
- **What you see in the screenshot:** **Agent A (`D0`, `5,000`)** branches cleanly into **Helper B (`D1`, `1,500`, `REVOKED`)** with its dashed red edge pointing to the blocked **4K Streaming Team Bundle** attempt, alongside the green **Q3 Customer Dataset (`1,400`, `PAID`)** branch.

---

### 7. Zero-Login Public Proof Verifier (`/verify/[token]`)

![Public Proof Verification Page](docs/screenshots/08-verify-public.png)

Anyone given an order's share link (`/verify/[token]`) can independently verify its complete cryptographic integrity in their browser without logging in or trusting the ProofPay server.
- **How it works:** `/api/verify/[token]` strips participant names and vendor wallet privacy fields (`privacy-preserving receipt`), returning only the hash-chained event sequence, public EIP-712 `MissionCapsule` parameters + signature, and recorded blockchain `PPA1` anchor metadata.
- **Client-Side Verification:** `VerifyPage` and `VerifyProofs` recompute SHA-256 hashes over every event (`seq`, `at`, `actor`, `type`, `payload`, `prevHash`), recover the EIP-712 signing wallet locally via Viem, and verify the **72-byte `PPA1`** calldata commitment against the configured EVM RPC. A Python standalone CLI (`python tests/verify_chain.py --url ...`) reproduces the exact same check outside the browser.

---

### 8. Interactive Tamper Simulation & Hash-Chain Break Detection

![Client-Side Tampering Detection](docs/screenshots/09-verify-tamper.png)

The public verification page lets auditors actively test ProofPay's tamper-evident guarantees in-browser without mutating server records.
- **How it works:** Clicking **Change an amount** adds `1` DemoUSD to an event (`amount 1400 became 1401`) or clicking **Delete the newest entry** / **Try raising the budget ×10** perturbs a local copy and re-runs the hash-chain and EIP-712 verifiers immediately.
- **What you see in the screenshot:** Because changing even `1` DemoUSD breaks the SHA-256 digest link to every subsequent event, the banner flips immediately to **`✗ Tampering detected — This event's content does not match its hash, so it was changed.`**

---

### 9. Voice Guardian Assistant & Vendor Marketplace

![Voice Guardian Assistant & Vendor Marketplace](docs/screenshots/10-marketplace-voice.png)

A persistent **Talk to your Guardian** assistant (`VoiceAgent` on the left) works alongside the filterable **Marketplace** (`SearchControls` + service cards on the right) to translate natural-language goals into policy-compliant agents.
- **How it works:** Owners click the microphone (`MediaRecorder` -> `/api/voice/transcribe` using Gnani `prisma-v3.0` or OpenAI) or type a goal such as `"I need research done, budget 2000"`. If execution mode or priority is ambiguous, the Guardian asks clarifying follow-ups (*"Should this agent act autonomously within its signed limits, or ask you before every purchase? Also tell me if speed, price, or quality matters most."*) before generating an agent draft validated by `validateDraft()`. When cloud keys are unset, the deterministic local parser (`voice-parse.ts`) handles intent extraction cleanly without failing.
- **Marketplace Search:** `/api/market/search` filters vendor services across canonical categories (`DATA_PROCESSING`, `RESEARCH`, `DESIGN`, `MARKETING`, `ENGINEERING`, `LANGUAGE`, `ENTERTAINMENT`, `GENERAL`), price bounds, delivery SLA, and rating sorts while hiding vendors' private negotiation floors (`floorPrice`).

---

### 10. Owner Spend Review, Negotiation Savings & Audit Trail

![Owner Spend Review Tab](docs/screenshots/11-spend-review.png)

The **Spend review** tab (`/api/market/review`) gives finance owners a consolidated post-purchase audit view of settled spend, negotiation savings, purchase counts, and flagged items (`WORTH A LOOK`).
- **How it works:** Each line item pairs the paid `DemoUSD` amount with the agent's stated purpose (`Why`), executing agent (`Agent A (Acme)`), final settlement state (`Paid`), and vendor track record (`1 finished job, 100% accepted`). Full account records are downloadable in JSON or CSV via `/api/market/export`.

---

### 11. Transaction Time Machine (Historical Policy Replay)

![Transaction Time Machine Replay](docs/screenshots/12-time-machine.png)

**Time Machine** (`/api/market/time-machine`) answers compliance and post-mortem questions such as *"Would this purchase have been approved 10 minutes ago before the owner updated limits or revoked a helper?"*
- **How it works:** Reconstructs each agent's exact historical existence, signed capsule, allocation, `ESCROW_FUNDED`/`REFUNDED` spend balance, revocation timestamp, and kill-switch state at any chosen `atTime` from persisted Black Box audit records (`agentSpentAtTime()`), then evaluates `guardianCheck()` at both `atTime` and `now` side-by-side without ever creating orders or moving funds.
- **What you see in the screenshot:** At `8:08:00 AM` (prior to Acme setup), replay accurately reports `not_created, 0 DemoUSD free` vs. `Now (active, 3,600 DemoUSD free)` alongside an itemized diff explaining why historical vs. current policy verdicts differ.

---

### 12. Digital Immune System (`SIMULATED · ADVISORY ONLY`)

![Digital Immune System Panel](docs/screenshots/13-immune-system.png)

The **Immune (SIM)** tab (`/api/market/immune`) aggregates rule-based behavioral anomaly signals from real Guardian blocks and order events to surface risky agents and potential blast radiuses.
- **How it works:** `computeImmuneSystem()` scores each agent (`0–100`) based on total blocked attempts (`+15` per block up to `40`), burst probing (`>= 2` blocks within 15 minutes, `+25`), scope/vendor policy violations (`+20`), revoked/expired/paused attempts (`+25`), high 5-minute velocity (`>= 4` attempts, `+15`), and frequent rejections/declines (`+10`). It calculates severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), descendant & open-escrow **blast radius**, and recommends `MONITOR`, `PAUSE_AGENT`, `REVOKE_AGENT`, or `KILL_SWITCH`.
- **Advisory Boundary:** Strictly labeled **`SIMULATED · ADVISORY ONLY`**—this module never alters or overrides deterministic Guardian verdicts automatically.

---

### 13. Scoped Dataset Sharing Permissions & Instant Revocation

![Dataset Sharing Permissions Panel](docs/screenshots/14-datasets.png)

The **Datasets** tab (`/api/market/datasets`) lets owners grant vendors explicit, field-scoped dataset access permissions tied to an active agent, target vendor wallet, and optional escrow order.
- **How it works:** Authorizing a share records allowed column names (`fieldsAllowed`, e.g., `customer_id, email_domain, region`), scope notes, payload byte count, and a `SHA-256` payload fingerprint (`7a32790e7ce3c976...`). Vendors querying `/api/market/datasets` only see `ACTIVE` shares explicitly authorized for their wallet; clicking **Revoke access** flips the state to `REVOKED` and immediately removes vendor visibility while logging the authorization event.

---

### 14. Emergency Kill Switch & Cascading Revocation

![Emergency Kill Switch Confirmation Modal](docs/screenshots/15-kill-switch-modal.png)

When an owner suspects prompt injection, compromised credentials, or runaway agent behavior, clicking **Kill switch** triggers an account-wide emergency halt (`/api/market/kill-switch`).
- **How it works:** Confirming the modal marks `db.killSwitch[owner].paused = true` with an audit-logged reason, cascades immediate `revoked` status across every active root agent and descendant sub-agent, cancels all open negotiations (`AGREED`, `ESCALATED`, `QUESTIONS` → `CANCELLED`), and relays `activateKillSwitch()` on `MissionRegistry.sol` when contracts are active.
- **Irreversible Agent Safety:** Even after clicking **Resume account** to clear the global pause (`paused = false`), previously revoked agents **remain permanently revoked** so compromised mandates cannot silently reactivate.

---

### 15. Vendor Desk, Service Catalog & Reverse-Auction Negotiation (`/vendor`)

![Vendor Dashboard & Service Catalog](docs/screenshots/16-vendor-dashboard.png)

Switching role via **Switch to Vendor** opens `/vendor` (`VendorDashboard`), giving service providers dedicated KPIs (`Waiting for you`, `In escrow`, `Paid to you`, `Your track record`), an order fulfillment workflow (`New requests` → `In progress` → `Delivered` → `Finished`), a **NegotiationInbox**, pricing **Insights** (`/api/market/insights`), and catalog management (**My services**).
- **Private Negotiation Floors:** When listing a service, vendors can optionally configure a private `Lowest price you will take` (`floorPrice`). `publicService()` strips `floorPrice` from all buyer-facing responses—buyers only see a `negotiable: true` badge while structured counter-offers (`negotiate.ts`) respect the vendor's floor automatically.

---

### 16. Contextual Agent & Vendor Reputation (`/api/market/reputation`, `ReputationRegistry.sol`)

![Contextual Agent and Vendor Reputation Tab](docs/screenshots/18-reputation.png)

The **Reputation** tab (`ReputationPanel` + `web/lib/reputation.ts`) builds a category-specific, Black Box–linked performance record for both buyer agents and vendor counterparties—never synthetic star ratings.
- **How it works:** `computeContextualReputation()` aggregates per-category metrics directly from persisted orders, deliveries, disputes, and Guardian blocks (`verifiedDeliveries`, `blockedAttempts`, `disputedOrders`, `settledVolume`, and `uniqueCounterparties`), while completed settlements also record deduplicated feedback in [`ReputationRegistry.sol`](contracts/src/ReputationRegistry.sol).
- **What you see in the screenshot:** Agents without activity display **`No history`**, while **Agent A (Acme)** shows **`100% settled · 1 verified · 0 blocked · 1,400 DemoUSD`** under **Data processing** with a clickable order evidence pill (`or_...`) linking straight to the receipt, alongside **Helper B**'s blocked **Entertainment** attempt.

---

### 17. Post-Delivery Agent-to-Agent Negotiation Court (`ProofPayEscrow.sol`)

![Negotiation Court Split Settlement Panel](docs/screenshots/19-negotiation-court.png)

When work is incomplete or disputed, **Open Dispute Court** lets owners or vendors freeze escrow into formal arbitration rather than settling for an all-or-nothing rejection.
- **How it works:** [`web/lib/court.ts`](web/lib/court.ts) and `/api/market/orders/[id]` move the order cleanly through `DISPUTED` (`RAISED` → `SELLER_RESPONDED` → `SETTLED` / `SPLIT_SETTLED`), pairing deterministic `ruleEvaluation` checks with seller counter-evidence on `/vendor`, an adjustable **0%–100%** split slider, hash-chained `DISPUTE_RAISED` / `DISPUTE_RESPONSE` / `DISPUTE_SETTLED` events, and atomic on-chain split payout + budget refund in `ProofPayEscrow.resolveDispute()`.

---

### 18. Temporary Agent Suspend/Resume & W3C VC 2.0 Capsule Export

![Temporary Agent Pause and W3C VC Controls](docs/screenshots/20-suspend-pause.png)

To support *"freeze now, investigate later"* workflows without losing delegated sub-agent allocations—and to export portable credentials—agent cards support both **Pause / Resume** and **Export W3C VC**:
- **Temporary Suspend (`MissionRegistry.suspend` / `unsuspend`):** Clicking **Pause** freezes the agent (`SUSPENDED` badge, blocks spend across it and its helpers) while keeping parent budget allocation intact until **Resume** or permanent **Revoke**.
- **W3C VC 2.0 (`did:pkh`) Export:** Clicking **Export W3C VC** on any signed agent downloads a W3C Verifiable Credential 2.0 JSON envelope (`capsuleToW3CVC` in `web/lib/capsule.ts`) embedding `did:pkh:eip155:84532:<owner>`, capsule bounds, and the EIP-712 `Eip712Signature2024` proof.

---

### 19. Responsive Multi-Device Support (`1280×800`, `768×1024`, `390×844`)

![Mobile Owner Dashboard (390x844)](docs/screenshots/17-mobile-dashboard.png)

All interactive workflows—including `/welcome`, `/dashboard`, `/vendor`, and `/verify/[token]`—adapt cleanly across desktop (`1280×800`), tablet (`768×1024`), and mobile (`390×844`) layouts (`overflow: false`, `scrollWidth <= innerWidth`), stacking the Voice Guardian drawer cleanly above workspace tabs and controls on narrow viewports.

---

## Why ProofPay?

Autonomous AI agents can draft vendor briefs, negotiate prices, and initiate purchases, yet giving an LLM raw access to a treasury or payment card exposes the owner to prompt injection, scope creep, unconstrained sub-agent delegation, and silent overspending.

ProofPay separates **agent reasoning** from **spending authority**:
1. An agent **cannot spend** until its human owner signs an **EIP-712 v2 Mission Capsule** specifying category, total budget, per-transaction cap, approval threshold, allowed vendors, expiry, and delegation depth.
2. Every purchase proposal is evaluated by the **deterministic Guardian** before escrow lock—and independently verified on-chain by `MissionRegistry` and `ProofPayEscrow` using the agent's `PurchaseIntent` and Guardian's `GuardianAttestation`.
3. Advisory AI scope-drift analysis can **escalate** risk (`APPROVE` → `REVIEW` or `BLOCK`), **never weaken or override** a deterministic `BLOCK`.
4. Every state transition is appended to a **SHA-256 hash-chained Black Box** (`AnchorLog` supports 72-byte `PPA1` on-chain commitment calldata).

---

## Key Features Summary

- **Wallet-Based Authentication (`/welcome`, `/api/auth/*`):** Passwordless SIWE-style challenge/nonce verification supporting injected EIP-1193 wallets (e.g., MetaMask) and an explicit browser-local **Demo Wallet** (`SIMULATED`) with separate **Owner** and **Vendor** role workspaces on the same wallet address.
- **Autonomous Agent Runtime, TypeScript SDK & Stdio MCP Server (`/api/agent/*`, `sdk/`):** Owners mint SHA-256-hashed agent API keys (`pp_agt_...`) and vendors mint seller-agent keys (`pp_vnd_...`) for `Agent-backed` listings. External AI agents or the dashboard's **Run autonomously** loop execute `Mandate -> Discover -> Verify Trust -> Negotiate -> Propose + PurchaseIntent -> Guardian -> Auto-Fund & Anchor` (plus autonomous deliverable verification/settlement), accessible via REST, [proofpay-agent.mjs](sdk/proofpay-agent.mjs), and the JSON-RPC stdio MCP server ([proofpay-mcp-server.mjs](sdk/proofpay-mcp-server.mjs)).
- **EIP-712 v2 Mission Capsules & Dual-Signed Agent Identities:** Capsules bind owner limits directly to `verifyingContract` (`MissionRegistry`), `chainId`, nonce, expiry, private task hash (`capsuleHash`), per-tx cap, review threshold, vendor allowlist, and delegation flags. Helper agents (`AgentRegistry`) pair a deterministic agent key with dual signatures (`ownerSig` + `agentSig`), and signed capsules export as **W3C VC 2.0 (`did:pkh`)** credentials (`Export W3C VC`). Backward compatibility with legacy v1 capsules is preserved cleanly and flagged in UI.
- **Deterministic Guardian + Strict AI Advisory Escalation:** Checks signature integrity, expiry, kill-switch status, revocation, temporary suspension, category allowlist, remaining budget, per-tx cap, vendor allowlist, and owner-approval thresholds (`REVIEW` requires explicit `confirm: true`).
- **Attenuated Multi-Agent Delegation (Max Depth 3):** Parent agents can spawn sub-agents whose budget, expiry, category, per-tx cap, and approval thresholds can only stay equal or become stricter (`validateDelegationRules`). Revoking a parent cascades instantaneously to all descendants.
- **Temporary Suspend/Resume & Emergency Kill Switch (`/api/market/agents`, `/api/market/kill-switch`):** Owners can temporarily **Pause / Resume** individual agents (`SUSPENDED` in `MissionRegistry.sol`) without forfeiting helper budget allocations, or trigger the account-wide **Emergency Kill Switch** to pause the workspace, cancel open negotiations, and permanently revoke all active agents.
- **Marketplace, Reverse-Auction & Post-Delivery Negotiation Court:** Owners search vendor listings cleanly, run structured pre-purchase price negotiations (`negotiate.ts` hiding `floorPrice`), or escalate partial/disputed orders to **Negotiation Court** (`ProofPayEscrow.raiseDispute` / `respondToDispute` / `resolveDispute` + `web/lib/court.ts`) for rule evaluation and atomic `vendorBps` split payouts.
- **Escrow State Machine, Payment Promise & Delivery Verification:** Transitions orders cleanly across `PROPOSED` → `PENDING` → `ACCEPTED` → `SUBMITTED` → `RELEASED` (plus `DISPUTED`, `SPLIT_SETTLED`, `BLOCKED`, `REJECTED`, `DECLINED`, `CANCELLED`, `EXPIRED`, `REFUNDED`). Format/size checks run automatically on submitted deliverables while final payout release remains an explicit owner action—backed by a **Payment Promise** clock (`REVIEW_WINDOW_HOURS`, default `72h`, clamped to the 15-day MSMED Act s.15 threshold) that auto-releases verified deliveries if the owner stays silent while holding failed deliverables (`releaseHeld`) for manual review or Negotiation Court.
- **India-First Localization & Illustrative GST Layer (`DemoINR`):** Formats monetary values in Indian numbering (`en-IN` lakh/crore grouping) across UI and proofs, adds an **English / Hindi** (`Noto Sans Devanagari`) UI toggle (`web/lib/i18n.tsx`), validates 15-character GSTIN check digits (`web/lib/gstin.ts`), splits 18% GST into intra-state `CGST + SGST` or inter-state `IGST` with indicative SAC headings, and serves a CSP-isolated printable HTML/JSON invoice at `GET /api/market/orders/[id]/invoice` (explicitly marked as simulated `DemoINR` / non-statutory).
- **Contextual Per-Skill Reputation (`Reputation`, `/api/market/reputation`, `ReputationRegistry.sol`):** Computes real Black Box–linked, per-category track records (`verifiedDeliveries`, `blockedAttempts`, `disputedOrders`, settled volume, unique counterparties, and cold-start `"No history"`) for both buyer agents and vendors, with clickable drill-down links to receipts.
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
    Rep["ReputationRegistry.sol"]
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
  ChainRelay --> Rep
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
| Smart Contracts | Solidity + `solc` | `0.8.28` | `DemoUSD`, `AgentRegistry`, `MissionRegistry`, `ProofPayEscrow`, `AnchorLog`, `ReputationRegistry` |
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
│   │   ├── MissionRegistry.sol      # EIP-712 v2 Mission Capsule, Suspend & attenuation enforcement
│   │   ├── ProofPayEscrow.sol       # Escrow settlement, intents & Negotiation Court split payouts
│   │   └── ReputationRegistry.sol   # On-chain per-category contextual reputation feedback
│   ├── scripts/
│   │   ├── compile.mjs              # Compiles Solidity 0.8.28 -> web/lib/contract-abis.ts
│   │   ├── deploy.mjs               # Deploys all 6 contracts & updates deployment manifest
│   │   ├── local-rpc.mjs            # Zero-dependency local EVM JSON-RPC node (:8545)
│   │   └── verify-local-e2e.mjs     # End-to-end JSON-RPC verification script
│   └── test/
│       ├── harness.mjs              # EthereumJS VM test harness
│       └── proofpay.test.mjs        # 15 contract verification suites
├── web/
│   ├── app/
│   │   ├── page.tsx                 # Editorial 3D scroll landing page (Lenis scoped to /)
│   │   ├── welcome/page.tsx         # MetaMask & Demo Wallet sign-in wizard
│   │   ├── dashboard/page.tsx       # Owner command center & tabs
│   │   ├── vendor/page.tsx          # Vendor desk, negotiations & catalog
│   │   ├── profile/page.tsx         # Wallet, GSTIN, export & account management
│   │   ├── verify/[token]/page.tsx  # Public zero-login proof verifier
│   │   └── api/                     # Auth, Market, Contracts, Voice, Verify & Invoice API routes
│   ├── components/
│   │   ├── dashboard/               # AgentTree, LineageMap, GuidedDemo, SignCapsule, Orders, Reputation, TimeMachine, Immune, Datasets
│   │   ├── vendor/                  # VendorDashboard, NegotiationInbox, InsightsPanel, ServicesPanel
│   │   ├── rooms/ & dive/           # Interactive landing rooms & depth rail
│   │   ├── verify-page.tsx          # Client-side hash-chain + tamper UI
│   │   └── verify-proofs.tsx        # Client-side EIP-712 + on-chain anchor verification
│   ├── lib/
│   │   ├── capsule.ts & intents.ts  # EIP-712 v2 schemas, W3C VC 2.0 export & signature checks
│   │   ├── agents.ts                # Hierarchy, DemoINR formatting, temporary suspend/resume & attenuation
│   │   ├── market.ts & market-ops.ts# Guardian, negotiation, escrow, Payment Promise & order engine
│   │   ├── court.ts & reputation.ts # Post-delivery Negotiation Court & per-category reputation
│   │   ├── gst.ts, gstin.ts & i18n.tsx # India GSTIN checksum, CGST/SGST/IGST invoice & EN/HI localization
│   │   ├── market-store.ts          # Serialized PostgreSQL / PGlite store + persistent nonces/rate limits
│   │   ├── anchor.ts & anchor-relay.ts # 72-byte PPA1 encoding & RPC anchor submission
│   │   ├── contracts.ts & contract-relay.ts # Viem contract readers, wallet balance checks & relayer helpers
│   │   ├── scope-drift-ai.ts        # Escalate-only AI + deterministic heuristic checker
│   │   ├── agent-auth.ts & agent-runner.ts # Hashed pp_agt/pp_vnd API keys & autonomous LLM/heuristic buy loop
│   │   ├── advanced-features.ts     # Time Machine & Simulated Digital Immune System
│   │   └── voice*.ts                # Gnani + OpenAI voice pipeline & deterministic fallback
│   ├── tests/                       # 187 unit/integration tests + 6 Python E2E suites + verify_chain.py
│   ├── vercel.json                  # Vercel Next.js build & install configuration
│   ├── .env.example                 # Template environment configuration
│   └── next.config.ts               # Cache Components + CSP & security headers config
├── sdk/
│   ├── proofpay-agent.mjs & .d.ts   # Zero-dependency TypeScript/ESM external agent SDK client
│   ├── proofpay-mcp-server.mjs      # Stdio Model Context Protocol (MCP JSON-RPC 2.0) server (8 tools)
│   └── demo-autonomous-agents.mjs   # Standalone external buyer + seller agent E2E script
└── docs/
    ├── AUDIT.md
    ├── HANDOFF.md
    ├── ProofPay-India-update.pdf    # India-first, GST, Payment Promise & security summary
    ├── PROOFPAY_PRD_TRD.md
    └── screenshots/                 # 20 verified live screenshots captured from localhost:3000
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
npm test          # Compiles contracts -> web/lib/contract-abis.ts and runs 14 tests

cd ../web
npm install
```

### 2. Configure `web/.env.local`

Copy `web/.env.example` to `web/.env.local` and set at minimum `AUTH_SECRET` and `AGENT_KEY_SECRET`:

| Variable | Required | Default / Example | Description |
| :--- | :---: | :--- | :--- |
| `AUTH_SECRET` | Yes | `32+ random characters` | Secret key signing HTTP-only JWT session cookies (`pp_session`). |
| `AGENT_KEY_SECRET` | Yes (when using agents) | `32+ random chars or 64 hex chars` | Encrypts server-custodied agent signing keys at rest with **AES-256-GCM** (unique IV + GCM auth tag; fails closed if missing). |
| `DATABASE_URL` | No | *(empty → PGlite)* | PostgreSQL connection string (`postgres://...`). Empty uses embedded PGlite. |
| `DEMO_MODE` | No | `0` *(disabled by default)* | Set to `1` only in dev/demo environments to enable `/api/market/demo/scenario` (`[DEMO]` test-wallet vendors & synthetic `user1@example.com` data). |
| `CONTRACT_RPC_URL` | No | `http://127.0.0.1:8545` | JSON-RPC URL for `MissionRegistry`, `AgentRegistry`, `ProofPayEscrow`, `ReputationRegistry`. |
| `ANCHOR_RPC_URL` | No | `https://sepolia.base.org` | JSON-RPC URL used when anchoring/verifying `PPA1` 72-byte commitments. |
| `ANCHOR_PRIVATE_KEY` | No | *(local test key only)* | Server relayer key used for on-chain anchoring & contract relays. **Never commit real keys.** |
| `GUARDIAN_PRIVATE_KEY` | When attesting | *(local dedicated test key only)* | Dedicated signer key for EIP-712 `GuardianAttestation` payloads. Must differ from `ANCHOR_PRIVATE_KEY` (refuses to attest or fall back if unset). |
| `NEXT_PUBLIC_*_ADDRESS` | No | *(read from manifest)* | Explicit overrides for `DEMO_USD`, `AGENT_REGISTRY`, `MISSION_REGISTRY`, `PROOF_PAY_ESCROW`, `ANCHOR_LOG`, and `REPUTATION_REGISTRY` addresses (set all 6 explicitly on Vercel when Root Directory is `web`). |
| `REVIEW_WINDOW_HOURS` | No | `72` *(clamped 15d)* | Payment Promise review window before auto-releasing check-passing deliveries. |
| `OPENAI_API_KEY` | No | *(empty → heuristic fallback)* | Optional OpenAI key for streaming voice interpretation (`gpt-4o-mini`), scope drift advisory, and fallback STT/TTS. |
| `GNANI_API_KEY` | No | *(empty)* | Optional Gnani.ai key **exclusively for voice STT/TTS** (`prisma-v3.0`, `timbre-v2.5`). |

### 3. Run Local EVM + Web Application

In Terminal 1 (starts local EVM JSON-RPC on `http://127.0.0.1:8545`, Chain ID `84532`, and deploys all 6 contracts automatically):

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

### 4. Deploying to Vercel & Base Sepolia

1. **Deploy smart contracts to Base Sepolia:** Compile contracts (`cd contracts && npm run compile`) and deploy with a funded Base Sepolia deployer key plus an explicit dedicated `GUARDIAN_SIGNER` address:
   ```bash
   DEPLOYER_PRIVATE_KEY=0x... GUARDIAN_SIGNER=0x<guardian_address> node scripts/deploy.mjs
   ```
   Ensure `ANCHOR_PRIVATE_KEY` (relayer) is also funded with Base Sepolia ETH and differs from `GUARDIAN_PRIVATE_KEY`.
2. **Provision PostgreSQL (`DATABASE_URL`):** Embedded `PGlite` is local-only and cannot persist on Vercel serverless functions. Point `DATABASE_URL` to a managed PostgreSQL instance (e.g., Neon; outbound port `5432` required; never Supabase).
3. **Configure Vercel (`web/vercel.json`):** Set the Vercel project **Root Directory** to `web`, set `AUTH_SECRET` (32+ chars), `AGENT_KEY_SECRET` (32+ chars / 64 hex), `DATABASE_URL`, `CONTRACT_RPC_URL` / `ANCHOR_RPC_URL`, `ANCHOR_PRIVATE_KEY`, `GUARDIAN_PRIVATE_KEY`, `DEMO_MODE` (`0` for strict mode or `1` for showcase demos), and all 6 `NEXT_PUBLIC_*_ADDRESS` contract addresses (`../contracts/deployments/base-sepolia.json` sits outside `web/`).

---

## Smart Contracts

All 6 contracts live in `contracts/src/` and compile cleanly with **Solidity `0.8.28`** (`viaIR: true`, optimizer `200` runs). Compilation automatically regenerates `web/lib/contract-abis.ts`.

| Contract | Role & Key Functions |
| :--- | :--- |
| **`DemoUSD.sol`** | Simulated 6-decimal ERC-20 (`UNITS_PER_CENT = 10_000`) with owner `mint()`, `faucet()` (10,000 DemoUSD / 24h cooldown), `approve()`, `transfer()`, `transferFrom()`. |
| **`AgentRegistry.sol`** | Registers deterministic agent wallets (`registerAgent`) with **dual EIP-712 signatures** (`ownerSig` + `agentSig`), manages agent revocations (`revokeAgent`, `isRegistered`, `isWalletActive`), and enforces owner authority. |
| **`MissionRegistry.sol`** | Verifies **EIP-712 v2 Mission Capsules** (`MissionCapsule` bound to `verifyingContract` + `chainId`, `agentWallet`, `perTxCapCents`, `reviewAboveCents`, `allowedVendors`, `delegationAllowed`, `maxDepth`, `expiresAt`). Enforces monotonic attenuation (`registerChildMission`), temporary pause (`suspend`/`unsuspend`), cascading revocation (`revokeMission`), emergency account kill switch (`activateKillSwitch`, `resumeFromKillSwitch`), and spend checks (`authorizeSpend`). |
| **`ProofPayEscrow.sol`** | Locks DemoUSD from owner into escrow via `createEscrow` or `createEscrowWithIntent` (verifying `PurchaseIntent`, `AgentRegistry`, and `GuardianAttestation`). Handles `submit`, `reject` (1 revision before refund), `release`, `refundExpired`, `claimAfterReview`, and post-delivery **Negotiation Court** (`raiseDispute`, `respondToDispute`, `resolveDispute` basis-point split payouts). |
| **`AnchorLog.sol`** | Minimal append-only `anchor(bytes32,bytes32,uint256)` contract for compact **72-byte `PPA1`** audit-head commitments (`magic[4] + orderHash[32] + headHash[32] + count[4]`). |
| **`ReputationRegistry.sol`** | Records deduplicated per-category contextual settlement feedback (`recordFeedback`, `getStats`) tracking completed jobs, verified vs. disputed outcomes, and settled cents volume. |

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
| | `GET \| POST \| PATCH \| PUT \| DELETE /api/market/agents` | Creates/resets/pauses (`suspend`)/resumes/revokes agents, enforces depth/attenuation rules. |
| | `GET \| POST /api/market/agents/[id]/sign` | Generates EIP-712 v2 typed data and verifies/stores signed Mission Capsule. |
| | `GET \| POST /api/market/agents/[id]/register` | Prepares/records `AgentRegistration` dual signatures and on-chain `MissionRegistry` sync. |
| | `GET \| POST \| DELETE /api/market/agents/[id]/token` | Mints, inspects, or revokes a SHA-256-hashed buyer agent API key (`pp_agt_...`). |
| | `POST /api/market/agents/[id]/run` | Executes the autonomous discovery → verify → negotiate → Guardian → fund decision loop with step trace. |
| | `GET \| POST \| DELETE /api/market/vendor/token` | Mints, inspects, or revokes a seller agent API key (`pp_vnd_...`). |
| **External Agent & A2A API** | `GET /api/agent/me` · `/discover` · `/reputation` | Bearer-authenticated agent mandate inspection, service discovery, and counterparty reputation checks. |
| | `POST /api/agent/negotiate` · `/buy` · `/run` | External agent negotiation, Guardian-checked purchase + auto-fund, and full autonomous buying loop. |
| | `GET /api/agent/orders` · `POST .../orders/[id]/settle` | Agent-scoped order tracking and autonomous deliverable check + release/dispute settlement. |
| | `GET /api/agent/seller/orders` · `POST .../orders/[id]` · `/services` | Seller-agent API for publishing `agentBacked` listings and accepting/delivering orders autonomously. |
| **Marketplace & Orders** | `GET \| POST /api/market/services` | Lists all active services (`?mine=1` for vendor), creates/updates vendor listings. |
| | `GET /api/market/search` | Searches listings by keyword, category, price band, delivery SLA, and rating sort. |
| | `GET \| POST /api/market/orders` | Lists role-scoped orders; proposes orders through Guardian + AI drift + `PurchaseIntent`. |
| | `GET \| POST /api/market/orders/[id]` | Advances escrow & Negotiation Court (`fund`, `accept`, `submit`, `reject`, `release`, `cancel`, `decline`, `dispute`, `dispute_respond`, `dispute_resolve`). |
| | `POST /api/market/orders/[id]/anchor` | Records an on-chain 72-byte `PPA1` anchor hash against an order's log head. |
| | `GET /api/market/orders/[id]/invoice` | Generates a self-contained printable HTML or `?format=json` illustrative GST invoice for paid/settled orders. |
| | `POST /api/market/orders/[id]/share` | Creates or revokes a privacy-preserving public `/verify/[token]` share token. |
| | `GET /api/market/activity` · `/review` · `/reputation` · `/export` · `/stats` · `/insights` | Audit timeline, spend review, per-category agent/vendor contextual reputation, CSV/JSON export, vendor metrics, and pricing insights. |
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
2. **Server-Verified On-Chain Receipts:** Escrow states (`REAL ON-CHAIN`) and kill-switch receipts are persisted only after verifying the actual on-chain transaction receipt (`to === ProofPayEscrow`/`MissionRegistry`), contract-emitted events (`EscrowCreated`, `Submitted`, `Released`, `Refunded`, `DisputeResolved`, `KillSwitchActivated`), and matching `escrowId`, `missionId`, `vendor`, and `amountCents`. Client-supplied `onChainEscrow` objects are ignored.
3. **Fair Negotiation Court Settlement:** Neither side can unilaterally override settlement payouts (`dispute_resolve` requires counterparty `dispute_respond` or `DISPUTE_RESPONSE_WINDOW` expiry; identical proposals settle via `mutual`, disagreeing proposals settle via deterministic `rule` evaluation, and client-supplied `arbitrator` overrides are rejected off-chain and in `ProofPayEscrow.sol`).
4. **Non-Blocking 3-Stage Anchoring:** Anchor jobs claim a short `SENDING` lock token inside Postgres/PGlite, execute blockchain RPC sends outside any database advisory lock, and commit results idempotently in a second short transaction (`POST /api/market/anchors/retry` requires `orderId`, verifies order ownership, and enforces a 10/hr/wallet limit).
5. **Encrypted Agent Keys & Dedicated Guardian Signer:** Server-custodied agent private keys are encrypted with **AES-256-GCM** using `AGENT_KEY_SECRET` (auto-migrating legacy plaintext entries idempotently and failing closed if unset). `GUARDIAN_PRIVATE_KEY` must be configured independently from `ANCHOR_PRIVATE_KEY` with no ephemeral fallback, and its public address + `ProofPayEscrow.guardianSigner()` alignment are surfaced on `/verify/[token]`.
6. **Gated Guided Demo & Auth Hardening:** `/api/market/demo/scenario` returns `403` unless `DEMO_MODE=1`, requires EIP-191 signatures from `[DEMO]` test wallets, and uses synthetic CSV rows (`user1@example.com`). Challenge and session cookies enforce separate JWT audiences (`proofpay:challenge` vs. `proofpay:session`), single-use login nonces (`pp_used_nonces`) and API rate limits (`pp_rate_limits`) persist in Postgres/PGlite, and responses enforce a restrictive `Content-Security-Policy` header.
7. **Secrets Hygiene:** No private keys or API secrets live in client bundles (`NEXT_PUBLIC_*` only holds contract addresses). `.env.local` and PGlite data directories remain untracked.

---

## Testing & Verification Results

All automated checks were executed after the latest changes on branch `saima-update`:

| Suite / Check | Command | Observed Result | Scope & Environment |
| :--- | :--- | :--- | :--- |
| **Solidity Compilation & Contract Tests** | `cd contracts && npm test` | **15 / 15 passed** (0 failed, 0 skipped) | Compiled 6 Solidity `0.8.28` contracts + ran EthereumJS VM suites (`proofpay.test.mjs`), including fair dispute windows/mutual/rule settlement & contract-written `ReputationRegistry`. |
| **Local EVM JSON-RPC E2E** | `node --import ../web/tests/register.mjs contracts/scripts/verify-local-e2e.mjs` | **PASSED** (`LOCAL EVM JSON-RPC END-TO-END VERIFICATION PASSED`) | Spawns `local-rpc.mjs` on `:18545`, signs v2 capsules + intents + dedicated Guardian attestations and executes transactions + reverts on-chain. |
| **Web Unit & Security Regression Tests** | `cd web && npm test` | **187 / 187 passed** (0 failed, 0 skipped) | Covers capsule v2/intents, policy/delegation, court/negotiation, auth token audience separation (`auth-tokens.test.mts`), Payment Promise, GSTIN/GST math, wallet balances, Guardian guide, 9 security suites, and autonomous agent tokens/loop/SDK/MCP (`autonomous-agent.test.mts`). |
| **TypeScript & ESLint** | `cd web && npx tsc --noEmit && npm run lint` | **0 errors, 0 warnings** | Full TypeScript & Next.js ESLint check across `web/`. |
| **Production Build** | `cd web && npm run build` | **Passed** (49 routes compiled) | Next.js `16.4.6` Turbopack production build. |
| **Full-Stack E2E Suites** | `cd web && python tests/run_e2e.py` | **6 / 6 suites passed** | Live HTTP workflows against `next start`: `e2e_market.py`, `e2e_profile.py`, `e2e_verify.py`, `e2e_insights.py`, `e2e_demo_and_features.py`, and `e2e_autonomous.py` (Bearer buyer/seller A2A + live stdio MCP subprocess). |

> [!NOTE]
> On Windows, invoke `python tests/run_e2e.py` instead of `python3 tests/run_e2e.py` (since `npm run test:e2e` defaults to `python3`).

---

## Current Status, Limitations & Manual MetaMask Guide

### Honest Scope & Verified Limitations
- **Simulated Funds (`DemoINR` / `DemoUSD`):** All token balances and escrow settlements inside the marketplace use simulated display `DemoINR` backed by the 6-decimal `DemoUSD` ERC-20 test token without fiat rails or mainnet value.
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
