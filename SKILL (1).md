---
name: proofpay
description: Master project blueprint for ProofPay, an identity-aware, authority-controlled, evidence-based payment protocol for autonomous AI agents (Code Relay 5.0, Web3 track, sub-track 02 Autonomous Agent Payments). Read this before implementing any ProofPay code, writing the pitch deck, preparing the demo, or discussing business strategy. It separates verified external facts, design decisions, assumptions and roadmap items.
---

# ProofPay — Master Project Document (SKILL.md)

**Event:** Code Relay 5.0, IIT Bhubaneswar (Web and Design Society) · **Track:** Web3 (AI × Web3, in association with Soulverse) · **Chosen sub-track:** 02 Autonomous Agent Payments (with Sub-track 01 "Identity for AI Agents" as its foundation)
**Document status:** v1.0, written 26 Nov 2026. Everything marked `[V]` was checked against a source listed in Section 21. Everything else is a design decision, assumption or hypothesis and is labelled as such.

> **Core principle:** Verify the agent. Verify the authority. Verify the work. Authorize the payment.
> **Design law:** An agent must never hold more authority than the task it was trusted to perform.

---

## Table of Contents

0. [How to read this document](#0-how-to-read-this-document)
1. [Corrections and findings you must read first](#1-corrections-and-findings-you-must-read-first)
2. [Competition intelligence (Code Relay 5.0)](#2-competition-intelligence-code-relay-50)
3. [The problem](#3-the-problem)
4. [Product vision and positioning](#4-product-vision-and-positioning)
5. [Feature specifications (12 features)](#5-feature-specifications)
6. [How the features work together (end-to-end)](#6-how-the-features-work-together)
7. [System architecture](#7-system-architecture)
8. [Security, trust and failure handling](#8-security-trust-and-failure-handling)
9. [Differentiation and competitive landscape](#9-differentiation-and-competitive-landscape)
10. [Dashboard and UX](#10-dashboard-and-ux)
11. [Round 1 prototype and Round 2 plan](#11-round-1-prototype-and-round-2-plan)
12. [Business model](#12-business-model)
13. [Go-to-market](#13-go-to-market)
14. [Market size](#14-market-size)
15. [Defensibility](#15-defensibility)
16. [Roadmap](#16-roadmap)
17. [Team structure and execution](#17-team-structure-and-execution)
18. [Testing and success metrics](#18-testing-and-success-metrics)
19. [Presenting to win: deck, story, judge Q&A](#19-presenting-to-win)
20. [Diagram index](#20-diagram-index)
21. [Reference library and evidence ledger](#21-reference-library-and-evidence-ledger)
22. [Self-review and final summary pack](#22-self-review-and-final-summary-pack)

---

## 0. How to read this document

### 0.1 Evidence and status labels

| Label | Meaning |
|---|---|
| `[V]` | Verified external fact. Source is in Section 21. |
| `[D]` | ProofPay design decision. Ours to change. |
| `[A]` | Our assumption. Not verified. Do not present as fact. |
| `[H]` | Business hypothesis. Needs customer evidence. |

| Build status | Meaning |
|---|---|
| **MUST BUILD** | Real code, real testnet contract or real backend logic. The demo fails without it. |
| **SHOULD BUILD** | Real but shallow implementation, if time permits. |
| **SIMULATE** | Demo simulation acceptable. Must be labelled "simulated" on screen and in the deck. |
| **ROADMAP** | Slide only. Never claim it exists. |

### 0.2 Honesty rules for everyone using this file (including AI coding assistants)

1. Never claim a feature is implemented unless it is MUST/SHOULD BUILD **and** shipped.
2. Never claim "ERC-8004 compliant" or "ERC-8183 compliant". Use "ERC-8004 identity used" or "ERC-8183-shaped escrow" only if true (see 7.5).
3. Never put a statistic in the deck that is not in Section 21 with its limitations.
4. AI is never the final authority on money. Deterministic code and contracts are.
5. A hash proves integrity of bytes, not quality of work. A signature proves key control, not real-world identity.
6. Testnet only. DemoUSD has no value. No real keys, seed phrases or API keys in git.

---

## 1. Corrections and findings you must read first

I inspected the uploaded files (the PPT template, the Web3 track PDF, the Web2 Agent Card PDF, and your master prompt). Several findings change the plan. These override anything later in the document that seems to conflict.

| # | Finding | Consequence |
|---|---|---|
| 1 | **The PPT template has only 5 content slides**: (01) Problem Statement, (02) Product Idea, (03) How Unique Is It, (04) Tech Stack, plus Team Members and a "Reach out" slide (removable). The brief's 16-slide outline does not fit. | Use the template. Compress the story into 4 content slides (Section 19.1). Do not add decorative slides without checking. |
| 2 | **The track PDF requires the deck to cover "how you will build it in 30 hours at Round 2"** and "why your solution needs AI, blockchain or decentralized identity", but the template has no dedicated slide for either. | Put "why each technology is essential" on Slide 02/03 and the 30-hour plan on Slide 04 (Tech Stack). Optionally email organizers to ask whether one extra slide is allowed. Do not assume. |
| 3 | **"A human must confirm any transaction that moves funds."** (Ground rules, track PDF.) Judging criterion 03 says the same. | In Round 1/2 the demo must show a human wallet confirmation on every fund-moving transaction (escrow funding and release). "Autonomous" means the agent proposes and prepares; the human confirms. Our Mission Capsule sets `humanApprovalAboveAmount = 0` for the demo. This is a feature, not a limitation. |
| 4 | **The Agent Card PDF is for the Web2 track ("AI & Automation")**, with TrueForge. You are in the Web3 track. | Do not fill the Agent Card. Confirm with organizers if unsure. It is not in the Web3 submission list. |
| 5 | **Sub-track choice is "choose one".** Sub-track 02 text: agents "discover, verify and pay other agents for services within spending limits set by the user". Sub-track 01 text: identity linked to the user, "permissions that can be delegated and revoked". | Declare **02**. ProofPay's delegation and revocation story naturally covers 01, so say it explicitly but do not claim to be in both. |
| 6 | **Prior art exists for every individual capability** (Section 9): Google AP2 mandates `[V]`, MetaMask delegations with caveats and redelegation (ERC-7710/7715) `[V]`, ERC-8183 job escrow with evaluator `[V]`, ERC-8004 identity/reputation/validation `[V]`. | Never say "first" or "only". Our claim is the **integration** and the **user-comprehensible control experience**. |
| 7 | **ERC-8004 and ERC-8183 are both Draft standards** `[V]`. ERC-8183's Rust SDK docs say "no official deployment yet" `[V]`. ERC-8004 identity and reputation registries are deployed; the Validation Registry was pulled back for rework `[V]`. | We can use ERC-8004 identity on a testnet. We must not depend on its Validation Registry or on a canonical ERC-8183 deployment. |
| 8 | **Judges score "simple enough for someone new to Web3."** Twelve features contradict that. | Lead with 3 flagship features. The rest are "supporting" or "roadmap". See 19.3. |
| 9 | **Round 1 = ideation deck; a working prototype is bonus points and the tie-breaker is "essential use of technology".** | Spend ~60% of Round 1 effort on the deck and ~40% on a thin, convincing proof. Do not build a full product for Round 1. |
| 10 | **The track emphasizes decentralized identity and verifiable credentials.** | Express the Mission Capsule as a signed, VC-style credential (EIP-712 now, W3C VC format as compatible design), tie agent identity to ERC-8004 / DID, and say so in the "Identity frameworks or credential standards used" declaration. |

---

## 2. Competition intelligence (Code Relay 5.0)

### 2.1 What the organizers actually wrote

**Web3 track, "What to build"** (paraphrased from the PDF): pick a real problem; design or build a solution using AI and decentralized identity technologies; solve a real-world problem; be simple enough for someone new to Web3; free-tier or open-source tools are fine.

**Round 1 judging, 25 points each, plus bonus:**

| # | Criterion (organizers' term) | What it means (paraphrased) |
|---|---|---|
| 01 | Real problem | A clear user, audience and real-world problem worth solving. |
| 02 | Essential use of technology | Meaningful use of AI, blockchain and identity. Technologies must be essential, not added on top. Decentralized identity and verifiable credentials are encouraged. |
| 03 | Usability and safety | Simple for Web3 newcomers; limits and human confirmation on anything that moves funds; security, privacy, data ownership, permission controls. |
| 04 | Feasibility | Realistic plan to build a working version in 30 hours. |
| Bonus | Working prototype | Bonus points. **Tie-breaker: higher Essential-use-of-technology score.** |

**Deck must cover:** (1) problem and who faces it; (2) solution and how it works; (3) why it needs AI, blockchain or decentralized identity and what value they bring; (4) architecture: AI models, blockchain, smart contracts, identity frameworks, credential standards, key tools; (5) how you will build it in 30 hours.

**Also declare:** the chain and why; smart contracts and tools; who your first user is; identity frameworks or credential standards used; testnet or synthetic data only.

**Ground rules:** free to enter; no real money; never commit private keys, seed phrases or API keys; human must confirm any fund-moving transaction.

**Not accepted:** generic chatbots with a token attached; AI wrappers that only post output to a chain; token launches; price-prediction or trading bots; ideas where AI, blockchain or identity could be removed without changing anything.

**PPT template slide titles (real):** Cover (Idea Title, Team Name (Registered), Domain, Track) → 01 PROBLEM STATEMENT → 02 PRODUCT IDEA → 03 HOW UNIQUE IS IT? → 04 TECH STACK → TEAM MEMBERS (lead + up to 3) → REACH OUT (removable).

### 2.2 The "removal test" — our most important defensive argument

The last "not accepted" line is the one that kills most AI×Web3 projects. Judges will mentally try to delete each technology. Pre-empt it:

| Technology | If removed, what breaks? (our answer) |
|---|---|
| **Blockchain** | Three mutually distrusting parties (owner, agent platform, service provider) need one neutral, tamper-evident source of truth for: *is this mandate still valid right now*, *who holds the escrowed funds*, and *what was authorized*. A provider cannot trust the buyer's own database to say "mandate not revoked". Escrow custody and revocation state must live somewhere none of them can silently edit. |
| **Decentralized identity / VC-style mandates** | The authority an agent carries must be verifiable by a third party (the provider) **without calling the agent platform**. A signed Mission Capsule bound to the owner's wallet and an ERC-8004 agent identity provides this. Without it, "authorized by whom?" is an unverifiable claim. |
| **AI** | The agents are the actors: a procurement agent that discovers providers, compares quotes and delegates subtasks; a scope-drift classifier that interprets free-text purchase intents against the mandate; an evaluator agent that checks deliverables against acceptance criteria. Without AI there is no autonomous behavior to govern. AI is *essential as actor and analyst*, **deliberately not** as authority. |

If the AI is only "a chatbot UI over an escrow contract", we lose. The demo must show an agent making a decision, a different agent trying something out of scope, and the system reacting.

### 2.3 Mapping judging criteria to ProofPay evidence

| Criterion | What to claim | **Evidence to show judges** (not just claim) |
|---|---|---|
| 01 Real problem | Agents already take actions their owners did not intend; authority behind agent spending is unverifiable. | Cited stats with limitations (Section 3.1); the 5,000-token scenario; named first user (3.6). |
| 02 Essential tech | Removal test above. | (a) Deployed testnet contract addresses on BaseScan; (b) a Foundry test log where an over-budget child spend *reverts on-chain*; (c) a live agent run showing LLM classification feeding a deterministic decision. |
| 03 Usability & safety | Every fund-moving tx needs wallet confirmation; limits are enforced by contract; plain-language decisions (APPROVE/REVIEW/BLOCK). | Screen recording of wallet confirm popups; Guardian screen with "why blocked" in plain English; kill switch demo. |
| 04 Feasibility | Vertical slice defined; modest contract count; reuse of OpenZeppelin and ERC-8004 registries. | The 30-hour plan with owners and hour budgets (11.6); Foundry tests already green; repo with commits. |
| Bonus prototype | Working demo. | Hosted link or 2-minute video, repo link, deployed contracts. |

### 2.4 Declarations block (copy into deck, Slide 04)

| Declaration | Our answer `[D]` |
|---|---|
| Chain and why | **Base Sepolia** testnet: EVM-compatible, free faucets, low fees, and ERC-8004 testnet registries are deployed on multiple testnets `[V: see 7.5]`. Verify the registry address and chain support before committing. |
| Smart contracts | `MissionRegistry` (mandates, delegation, revocation, budget), `ProofPayEscrow` (ERC-8183-shaped job escrow), `DemoUSD` (OpenZeppelin ERC-20 test token), optional `ServiceRegistry` (provider category binding). Identity via ERC-8004 Identity Registry (reuse, not rewrite). |
| Tools | Foundry, OpenZeppelin, Viem, React, FastAPI or Express, PostgreSQL, LangGraph, an LLM API on free tier, MetaMask. |
| First user | A small team running AI procurement/automation agents that buy API and data services (Section 3.6). |
| Identity / credential standards | ERC-8004 agent identity (draft), EIP-712 typed signatures, W3C Verifiable Credentials Data Model 2.0 and DIDs as *compatible representation* (not full implementation), ERC-1271 for contract-wallet signatures (future). |
| Data | Testnet DemoUSD and synthetic tasks only. |

---

## 3. The problem

### 3.1 The emerging problem

AI agents are moving from systems that answer questions to systems that act: they search for services, compare vendors, buy digital services, hire other agents, delegate subtasks, and spend money inside granted permissions. Once an agent spends someone else's money, a payment receipt is not enough. A transaction can *succeed* and still be **unauthorized, out of scope, over-delegated, unverified, or unauditable**.

A payment system can tell you that value moved. It cannot tell you:

- whether the agent was genuinely authorized by its owner;
- whether this purchase was inside the owner's intended scope;
- whether the agent was allowed to delegate, and to whom;
- whether a child agent received only the permissions it needed;
- whether the service was delivered and met the agreed requirements;
- whether the owner revoked authority before the transaction;
- whether the whole chain can be reconstructed afterwards.

> **Problem statement (formal).** As autonomous AI agents begin to purchase services, hire other agents and delegate subtasks, there is no widely adopted, verifiable way to establish, enforce and audit the *authority* behind each action an agent takes with another party's funds. The unsolved problem is not how agents pay; it is how the owner's authority is expressed as task-specific limits, attenuated correctly through delegation, checked before every payment, revocable in cascade, tied to evidence of delivery, and reconstructable afterwards.

**Evidence the problem is real and growing** (all with limitations; see Section 21 for full detail):

- `[V]` SailPoint's survey (Dimensional Research; n=353 IT professionals with enterprise security responsibilities; published 28 May 2025): 82% of organizations use AI agents; only 44% have policies to secure them; 80% say agents have taken unintended actions, including accessing unauthorized systems (39%); 16% said agents inappropriately ordered something (as reported by CFO Dive). **Limitation:** vendor-sponsored survey of perceptions and self-reported incidents; not a measured incident rate; sample not necessarily representative.
- `[V]` OWASP Top 10 for Agentic Applications (Dec 2025) lists Agent Goal Hijack (ASI01), Tool Misuse & Exploitation (ASI02) and Identity & Privilege Abuse (ASI03) among the top risks. **Limitation:** a risk taxonomy, not incident statistics.
- `[V]` Gartner (press release, 25 June 2025) predicts over 40% of agentic AI projects will be canceled by end of 2027 due to escalating costs, unclear business value or inadequate risk controls; also predicts 33% of enterprise software will embed agentic AI by 2028. **Limitation:** analyst *predictions*, not measurements.
- `[V]` Payment and standards bodies are building for this: Google AP2 (Sept 2025) uses signed mandates; Coinbase x402 (May 2025) enables HTTP-native stablecoin payments for agents; ERC-8004 (Aug 2025) and ERC-8183 (Feb 2026) are draft Ethereum standards. This shows the *category* is real; it does not prove market size.

### 3.2 Why the problem exists

1. **Agent frameworks conflate "can call a tool" with "is authorized to spend".** A wallet key or API key gives binary, unbounded power.
2. **Delegation multiplies authority.** When Agent A hires Agent B, B often inherits A's credentials. OWASP names this class as Identity & Privilege Abuse (ASI03) `[V]`.
3. **LLM behavior is probabilistic.** Prompt injection or ambiguous goals can redirect an agent (ASI01/ASI02 `[V]`). A filter that is itself an LLM is not a security boundary.
4. **Payment rails record settlement, not authority.** Card networks, stablecoin transfers and plain escrow log *that* funds moved.
5. **No shared revocation signal.** Providers cannot cheaply check "was this agent's mandate revoked a minute ago?"

### 3.3 The running scenario (used throughout this document)

> **Acme Analytics** gives its procurement agent **Agent A** a budget of **5,000 DemoUSD** to buy one specific data-processing service. Mission: *"Clean and deduplicate the Q3 customer dataset (CSV, ≤2 GB); acceptable vendors: category DATA_PROCESSING; expires in 48 hours."*

| Step | What happens |
|---|---|
| 1. Owner authorizes | Acme's wallet signs a **Mission Capsule**: budget 5,000; category DATA_PROCESSING; may delegate to depth 1; child budget cap 1,500; human approval above 0 (demo). |
| 2. Parent permitted | Agent A may spend up to 5,000 on DATA_PROCESSING vendors, may delegate, but cannot exceed any limit. |
| 3. Child inherits | Agent A delegates **Agent B** a *sub-capsule*: 1,500 DemoUSD, one specific vendor "CleanCo", category DATA_PROCESSING, expires sooner, **cannot re-delegate**. |
| 4. What goes wrong | Agent B (compromised by a prompt injection in a vendor page, or simply drifting) attempts to buy a 1,500-token "premium streaming bundle" from an entertainment provider, and separately tries 2,000 tokens at CleanCo. |
| 5. Why ordinary payment rails miss it | The wallet has funds; the signature is valid; the transfer would settle. The rail has no concept of "the owner only authorized data processing, ≤1,500, for this vendor". |
| 6. What ProofPay checks | Agent identity; capsule signature; parent→child chain consistency; budget; category; vendor; expiry; revocation of every ancestor; approval requirement. |
| 7. How the violation is handled | Guardian returns **BLOCK** with machine-readable reasons (`CATEGORY_NOT_ALLOWED`, `BUDGET_EXCEEDED`). Even if Guardian were bypassed, `MissionRegistry` reverts the spend. |
| 8. Evidence recorded | A Black Box event (hash-linked) with capsule hash, chain, proposed action, checks, decision; anchor hash on-chain. |
| 9. Legitimate work proceeds | Agent B proposes 1,400 DemoUSD to CleanCo in-category: APPROVE → owner confirms in wallet → escrow funded → deliverable → evaluation → human release. |

### 3.4 Stakeholders

| Stakeholder | Pain point | Why existing approaches fall short | ProofPay value |
|---|---|---|---|
| Businesses deploying agents | Cannot bound or audit what agents buy | Shared API keys/cards give all-or-nothing power | Task-specific, expiring, signed limits plus audit trail |
| Individuals delegating purchases | Fear of runaway spend | Spend caps on cards are not task-aware | Plain-language Mission Capsule; kill switch |
| Agent developers | Must hand-build permission logic per integration | No shared mandate format | Reusable capsule schema and SDK (future) |
| Agent marketplaces | Cannot tell if a buyer agent is authorized | Reputation alone does not equal authority | Verifiable mandate check before accepting a job |
| Service providers | Get paid by agents with unclear authority; chargeback-style disputes | Card/escrow flows assume a human buyer | Verifiable authority + evidence-based release |
| Organizations running agent fleets | No visibility into who delegated to whom | Per-agent logs do not form a chain | Lineage graph, cascading revocation |
| Agent-commerce platforms | Need trust and dispute primitives | Each builds its own | Shared authority layer on top of identity and payments |

### 3.5 Problem statement variants

- **Formal:** see 3.1.
- **Competition-submission (≈60 words):** *"AI agents are starting to buy services and hire other agents with their owners' money, but today a successful payment doesn't prove the agent was authorized, stayed in scope, delegated safely, or delivered the work. ProofPay lets an owner sign a task-specific mandate, enforces it on every payment and delegation, links payout to evidence, and keeps a verifiable audit trail."*
- **Investor:** *"Enterprises are deploying agents faster than they can govern them (82% use agents; 44% have policies — SailPoint 2025). ProofPay is the authorization and settlement layer that makes agent spending governable: per-task mandates, enforced delegation, evidence-linked payouts, and audit-ready history. Revenue: per-settlement fees plus SaaS for policy, audit and fleet management."*
- **20-second spoken:** *"Give an AI agent your money and it can hire another agent that buys something you never approved. The payment still goes through. ProofPay stops that: you sign what the agent may do, every payment is checked against it before it happens, delegation can only shrink authority, and payment is released only against evidence."*
- **Opening line:** *"The payment succeeded. The agent was never authorized. Who do you blame?"*

### 3.6 First user (required declaration)

`[D]` **Primary first user:** a small AI automation agency or agent-startup team (2–10 people) that runs multi-agent workflows buying API/data/compute services on behalf of clients. They feel the pain acutely (client money, no formal procurement controls), adopt developer tools quickly, and can integrate an SDK. **Secondary:** individual power users delegating purchases to an assistant. **Not first:** large enterprises (long sales cycles; Section 13).

---

## 4. Product vision and positioning

**Name:** ProofPay.
**Positioning:** *An identity-aware, authority-controlled and evidence-based payment infrastructure for autonomous AI agents.*

### 4.1 What it is / is not

| ProofPay IS | ProofPay is NOT (merely) |
|---|---|
| A trust and authorization layer for agent commerce | A crypto wallet |
| A way to express task-specific financial permissions | A generic escrow contract |
| A validator of delegated authority | An AI chatbot |
| A transaction protection and monitoring layer | An agent marketplace |
| An evidence-linked settlement system | A reputation leaderboard |
| An auditable framework for agent-to-agent transactions | A payment gateway with an AI front end |

How these distinctions shape architecture:

- Not a wallet → we do **not** custody general-purpose keys; we enforce *scoped authority over a bounded budget*.
- Not generic escrow → escrow release depends on *both* valid authority at funding time *and* evidence at release time.
- Not a chatbot → the AI has no write authority over money; it advises, classifies and executes tasks.
- Not a marketplace → providers are inputs; ProofPay is the layer marketplaces can call.
- Not a reputation board → reputation is contextual, evidence-based, secondary (Feature 10).

### 4.2 Central philosophy → design rules

**"An agent should never have more authority than the task it was trusted to perform."**

| Design rule | Technical translation |
|---|---|
| Authority is per task, not per agent | Mission Capsule bound to a task, budget, category, vendor, expiry |
| Authority only shrinks down a chain | `child.budget ≤ parent.unallocated`; `child.expiry ≤ parent.expiry`; `child.depth = parent.depth+1 ≤ maxDepth`; `child.categories ⊆ parent.categories` |
| Check at execution time, not creation time | `isActive()` walks ancestors on every spend |
| AI advises; code decides | Guardian = deterministic rules + optional AI classifier; contract is the last line |
| Humans confirm money movement | EIP-712 owner approval and wallet transaction on every fund-moving step (demo setting) |
| Privacy by default | Only hashes and minimal enums on-chain; instructions and evidence off-chain |

---

## 5. Feature specifications

Every feature uses the same 13 fields: **(1) What · (2) Why · (3) Problem solved · (4) User interaction · (5) Internal workflow · (6) Technical implementation · (7) Blockchain interaction · (8) AI involvement · (9) Security · (10) Example · (11) Expected output · (12) Round 1 scope · (13) Future.**

Feature priority at a glance:

| # | Feature | Tier | Round 1 status |
|---|---|---|---|
| 1 | Mission Capsule | **Flagship USP 1** | MUST BUILD |
| 2 | ProofPay Guardian | **Flagship USP 2** | MUST BUILD |
| 6 | Agent Black Box | **Flagship USP 3** | MUST BUILD (thin) |
| 4 | Delegation Lineage Graph | Supporting | MUST BUILD (simple tree view) |
| 5 | Cascading Revocation | Supporting | MUST BUILD (lazy ancestor check) |
| 7 | Evidence-to-Payout Settlement | Supporting | MUST BUILD |
| 3 | Scope Drift Detection | Part of Guardian | MUST BUILD (category rules + LLM assist) |
| 8 | Transaction Time Machine | Supporting | SHOULD BUILD (it is Guardian in dry-run mode) |
| 11 | Emergency Kill Switch | Supporting | SHOULD BUILD (one contract function + button) |
| 9 | Digital Immune System | Supporting | SIMULATE (counters + flag) |
| 10 | Contextual Reputation | Supporting | SIMULATE / ROADMAP |
| 12 | Negotiation Court | Supporting | ROADMAP (state machine stub only) |

---

### FEATURE 1 — Mission Capsule: task-specific authority

**1. What it is.** A signed, machine-readable mandate that states exactly what one agent may do for one task: who authorized it, how much it may spend, on what category and vendors, until when, whether and how it may delegate, what counts as acceptable delivery, and when a human must approve. Conceptually similar to AP2's Intent Mandate `[V]` but extended with enforced delegation attenuation, on-chain revocation state, and escrow linkage `[D]`.

**2. Why necessary.** Agents otherwise get an all-or-nothing credential (wallet key, API key, card). A mandate makes authority *granular, expiring, verifiable by a third party, and attenuated through delegation*.

**3. Problem solved.** "Was this agent authorized to buy this, by whom, up to what limit?" becomes a checkable question with a deterministic answer.

**4. User interaction.** Owner opens *Create Mission*, picks an agent, writes the task in plain language, sets budget, category, vendor allowlist, expiry, delegation rules, approval rules. UI shows a plain-English summary ("Agent A may spend up to 5,000 DemoUSD on data-processing services until Friday 18:00. It may hire one helper with at most 1,500."). Owner clicks *Sign*; MetaMask shows the typed EIP-712 data; owner confirms; one tx registers the capsule hash and limits.

**5. Internal workflow.**
1. Frontend builds the capsule JSON from the form.
2. Backend canonicalizes (RFC 8785-style JSON canonicalization) and computes `capsuleHash = keccak256(canonical JSON)`.
3. Owner signs EIP-712 typed data containing the *enforceable fields* plus `capsuleHash`.
4. Backend stores full capsule (private text) in PostgreSQL.
5. Owner (or relayer, with owner's signature) calls `MissionRegistry.createMission(...)` storing only: `owner, agent, capsuleHash, budget, categoryBitmap, vendorAllowRoot or small allowlist, expiresAt, maxDepth, childBudgetCap, humanApprovalAbove`.
6. Event `MissionCreated` is emitted; indexer mirrors it to the DB; Black Box logs it.

**6. Technical implementation.** Solidity struct + EIP-712 domain (`name: "ProofPay"`, `version: "1"`, `chainId`, `verifyingContract`). Backend JSON schema validation (Zod or Pydantic). Capsule optionally wrapped as a W3C VC 2.0-style object (`issuer = did:pkh:eip155:84532:<owner>`, `credentialSubject = agent + limits`, proof = EIP-712 signature) as a *compatible* representation `[D]`; we do **not** claim full VC/DID stack compliance in Round 1.

**7. Blockchain interaction.** On-chain: hash, enforceable numeric/enum limits, status. Off-chain: task text, acceptance criteria text, approval contacts. The hash lets anyone later verify that a presented capsule JSON is exactly the one the owner committed to, without publishing it.

**8. AI involvement.** An optional *capsule drafting assistant* turns "buy a cleaning service for our Q3 CSV, under 5k" into a draft capsule the owner must review and sign. AI never signs.

**9. Security.** Replay: EIP-712 domain + per-owner nonce. Tampering: hash binding. Forgery: only the owner's signature creates a capsule (`msg.sender == owner` or valid signature). Overbroad capsules: UI warns (budget > threshold, no expiry, depth > 1). Phishing/blind signing: show typed data, not hex.

**10. Example.** See 3.3 and the JSON below.

**11. Expected output.** `missionId`, `capsuleHash`, tx hash, `MissionCreated` event, a capsule card in the dashboard with status ACTIVE.

**12. Round 1 scope.** MUST BUILD: schema, EIP-712 signing, `createMission`, hash anchoring, UI form with plain-English summary. SKIP: W3C VC packaging (slide only), revocation conditions beyond owner revoke, multi-approver.

**13. Future.** Capsule templates per industry; W3C VC export; ERC-7715-style permission request flow `[V: exists as MetaMask draft]`; multi-sig owners; capsule marketplaces.

#### 5.1.1 Mission Capsule JSON (sample, off-chain canonical form)

```json
{
  "schema": "proofpay.mission-capsule/v1",
  "capsuleId": "cap_01HZX...",
  "owner": { "address": "0xOWNER...", "did": "did:pkh:eip155:84532:0xOWNER..." },
  "agent": { "agentId": 17, "registry": "eip155:84532:0xIDENTITY_REGISTRY", "wallet": "0xAGENT_A..." },
  "task": {
    "description": "Clean and deduplicate Q3 customer CSV (<=2GB).",
    "acceptanceCriteria": [
      { "id": "ac1", "type": "deterministic", "check": "row_count_delta_pct <= 40" },
      { "id": "ac2", "type": "deterministic", "check": "duplicate_rate <= 0.01" },
      { "id": "ac3", "type": "llm_evaluator", "check": "Output schema matches input schema" }
    ]
  },
  "spending": {
    "token": "eip155:84532:0xDEMOUSD",
    "maxBudget": "5000000000000000000000",
    "perTxMax": "2500000000000000000000",
    "humanApprovalAbove": "0"
  },
  "scope": {
    "allowedCategories": ["DATA_PROCESSING"],
    "allowedVendors": ["0xCLEANCO...", "0xDATAFIX..."],
    "forbiddenCategories": ["ENTERTAINMENT", "GAMBLING"]
  },
  "time": { "notBefore": 1764151200, "expiresAt": 1764324000 },
  "delegation": {
    "allowed": true,
    "maxDepth": 1,
    "childBudgetCap": "1500000000000000000000",
    "childMustNarrowScope": true,
    "childMayRedelegate": false
  },
  "revocation": { "revocableBy": ["owner", "recoveryRole"], "autoRevokeOnFlag": false },
  "nonce": 42,
  "createdAt": 1764151000,
  "signature": { "type": "eip712", "signer": "0xOWNER...", "value": "0x..." }
}
```

| Field | Meaning and enforcement |
|---|---|
| `owner` | Address that signs and can revoke. DID is a *representation* of that address. |
| `agent` | ERC-8004-style identity (`agentRegistry:agentId`) plus the operating wallet that is allowed to sign intents. |
| `task.acceptanceCriteria` | Used by Evidence-to-Payout. Deterministic checks outrank LLM checks. Off-chain only; hash committed. |
| `spending.maxBudget` / `perTxMax` | Hard caps, enforced on-chain. Amounts in token base units. |
| `humanApprovalAbove` | Any spend above this needs owner wallet confirmation. **Set to 0 for Round 1** to satisfy the "human confirms every fund move" rule. |
| `scope.allowedCategories` | Category IDs (uint8 bitmap on-chain). Category is a property of the *listed service* (set in `ServiceRegistry`), not of the agent's claim. |
| `scope.allowedVendors` | Allowlist (small list on-chain or Merkle root). Empty = any vendor in allowed categories. |
| `time` | `expiresAt` enforced on-chain at every spend. |
| `delegation.*` | `maxDepth`, `childBudgetCap`, narrowing and no-redelegation rules enforced in `delegate()`. |
| `revocation` | Who may revoke. Prototype: owner only; recovery role roadmap. |
| `nonce`, `signature` | Replay protection and proof of owner intent. |

**Authority attenuation (formal rule).** For child capsule `C` derived from parent `P`:
`C.budget ≤ P.budget − Σ(budgets already allocated to P's other children)`
`C.expiresAt ≤ P.expiresAt` · `C.depth = P.depth + 1 ≤ P.maxDepth` · `C.categories ⊆ P.categories` · `C.vendors ⊆ P.vendors` (if P restricts) · `C.humanApprovalAbove ≤ P.humanApprovalAbove` · `C.delegationAllowed ⇒ P.delegationAllowed`.
Enforced three ways: (i) Guardian pre-check for clear errors; (ii) `delegate()` reverts if any rule breaks; (iii) signed delegation record by the parent agent so the chain is third-party verifiable.

**Capsule lifecycle:**

```mermaid
stateDiagram-v2
    [*] --> Draft: owner fills form
    Draft --> Signed: owner signs EIP-712
    Signed --> Active: createMission tx confirmed
    Active --> Active: spend or delegate within limits
    Active --> Suspended: kill switch
    Suspended --> Active: fresh authentication and owner resume
    Active --> Revoked: owner revokes
    Active --> Expired: expiresAt reached
    Active --> Completed: task settled
    Revoked --> [*]
    Expired --> [*]
    Completed --> [*]
```

---

### FEATURE 2 — ProofPay Guardian: transaction intelligence and protection

**1. What it is.** A pre-execution authorization service. Given a proposed action ("Agent B wants to pay CleanCo 1,400 DemoUSD for data cleaning"), it evaluates it against the capsule and the **entire delegation chain** and returns **APPROVE / REVIEW / BLOCK** with reasons.

**2. Why necessary.** Contracts can only check what they can see on-chain. Guardian adds richer pre-checks, human-readable explanations, ambiguous-intent routing and anomaly signals *before* any gas is spent or any wallet popup appears.

**3. Problem solved.** Prevents unauthorized and out-of-scope spending, and makes every decision explainable.

**4. User interaction.** Owner sees a Guardian decision card for each proposal: status chip, plain-English reason, the specific rule that triggered, the chain of authority, and (for REVIEW) *Approve / Reject* buttons.

**5. Internal workflow (see diagram).**
1. Agent submits an **Intent** (EIP-712 signed by agent wallet): `{missionId, vendor, serviceId, amount, token, descriptionHash, nonce, deadline}`.
2. Guardian loads capsule + chain from DB and *re-reads on-chain status* (never trusts cache alone).
3. **Deterministic checks** (any failure → BLOCK): identity, signature, nonce, capsule hash match, status, expiry, ancestor revocation, budget (remaining & per-tx), category (from ServiceRegistry), vendor allowlist, delegation permission, chain consistency.
4. **Review triggers** (→ REVIEW): amount above `humanApprovalAbove`; scope classifier confidence low; first-time vendor; anomaly flag from Immune System.
5. If all mandatory checks pass and no review trigger → APPROVE. (Round 1 demo: approval threshold 0 ⇒ outcome is "APPROVE, awaiting human wallet confirm".)
6. Guardian signs an **EIP-712 attestation** `{intentHash, decision, validUntil, guardianNonce}` which the contract verifies at funding.
7. Decision logged to Black Box.

**6. Implementation.** FastAPI/Express service; rule engine as ordered pure functions returning `{rule, pass, evidence}`; Postgres; viem/web3.py for on-chain reads; Guardian signer key held in env/KMS (testnet key, never committed).

**7. Blockchain interaction.** Reads: mission status, spent, parent links, revocation. Writes: none directly (it signs attestations; the owner's wallet or a relayer submits the tx). Contract re-checks core rules, so Guardian failure cannot cause an unauthorized spend if on-chain rules cover it (see 8).

**8. AI involvement.** Only two places: (a) *Scope classifier* maps free-text purchase descriptions to categories and similarity scores; (b) *anomaly/risk explainer*. Both may only push an outcome **toward REVIEW or BLOCK, never toward APPROVE** when a deterministic rule disagrees. **Hard rule: AI cannot approve its own payment.**

**9. Security.** Guardian is an off-chain trust assumption (documented in 8.3). Mitigations: contract re-enforces hard limits; attestations expire and are single-use; Guardian key rotation; decisions are logged; the owner can always override to REJECT.

**10. Example.** Agent B proposes (CleanCo, 1,400): all checks pass → APPROVE. Agent B proposes (StreamFlix, 1,500): category ENTERTAINMENT ∉ {DATA_PROCESSING} → BLOCK. Agent B proposes (CleanCo, 2,000): remaining child budget 1,500 → BLOCK `BUDGET_EXCEEDED`.

**11. Expected output.** See JSON.

```json
{
  "decisionId": "dec_8f31",
  "decision": "BLOCK",
  "intentHash": "0x9ab...",
  "missionId": 12,
  "chain": [{"missionId":10,"role":"owner-root"},{"missionId":11,"role":"agentA"},{"missionId":12,"role":"agentB"}],
  "checks": [
    {"rule":"AGENT_IDENTITY","pass":true},
    {"rule":"CAPSULE_SIGNATURE","pass":true},
    {"rule":"ANCESTORS_ACTIVE","pass":true},
    {"rule":"BUDGET_AVAILABLE","pass":true,"remaining":"1500"},
    {"rule":"CATEGORY_ALLOWED","pass":false,"expected":["DATA_PROCESSING"],"got":"ENTERTAINMENT"},
    {"rule":"VENDOR_ALLOWED","pass":false}
  ],
  "ai": { "scopeSimilarity": 0.12, "note": "advisory only" },
  "reasonPlain": "Blocked: this purchase is entertainment, but this agent may only buy data processing.",
  "attestation": null,
  "createdAt": 1764200000
}
```

**12. Round 1 scope.** MUST BUILD: ≥10 deterministic rules, three outcomes, attestation signature, plain-English reasons, AI classifier as advisory.

**13. Future.** Policy-as-code (Rego/CEL), per-organization policy packs, ML anomaly models, multi-guardian quorum, TEE-attested Guardian.

```mermaid
flowchart TD
    A["Agent signs Intent EIP-712"] --> B["Guardian loads capsule and chain"]
    B --> C["Read on-chain status: revoked, expired, spent"]
    C --> D{"All mandatory deterministic checks pass?"}
    D -- "No" --> X["BLOCK + reasons + Black Box event"]
    D -- "Yes" --> E{"Review trigger?"}
    E -- "Amount above approval limit / low AI confidence / anomaly" --> R["REVIEW: owner decides"]
    E -- "None" --> P["APPROVE: sign attestation"]
    R -- "Owner approves" --> P
    R -- "Owner rejects" --> X
    P --> W["Owner wallet confirms tx"]
    W --> K["Contract re-checks hard rules and executes"]
    K --> L["Black Box logs result"]
    X --> L
```

---

### FEATURE 3 — Scope Drift Detection

**1. What.** Detects when an agent's proposed action moves beyond the task it was assigned.
**2. Why.** Most real failures are not "hacker steals funds"; they are an agent doing something plausible-looking but unauthorized (OWASP ASI01/ASI02 `[V]`).
**3. Problem.** Category lists alone miss ambiguous cases ("cloud GPU credits" for a data task, "analytics subscription" for a data-cleaning task).
**4. User interaction.** The Guardian card shows a *Scope Drift* meter: IN SCOPE / AMBIGUOUS / OUT OF SCOPE, with the matched/unmatched reason. Ambiguous cases ask the owner.
**5. Workflow.**
1. Capsule stores `task.description`, `allowedCategories`, `forbiddenCategories`, `allowedVendors`.
2. Proposed action is normalized to `{vendor, serviceId, serviceCategory, descriptionText, amount}`.
3. **Deterministic layer:** service category (from `ServiceRegistry`) ∈ allowed? vendor ∈ allowlist? forbidden category? → hard in/out.
4. **Semantic layer (advisory):** embed or LLM-classify `descriptionText` vs `task.description`; output `{label, score, rationale}`.
5. Combine: deterministic OUT ⇒ BLOCK regardless of AI. Deterministic IN + AI "low similarity" ⇒ REVIEW. Deterministic IN + AI high ⇒ pass.
6. Log all inputs and outputs.
**6. Implementation.** Python classifier module (LangGraph node or plain function), temperature 0, structured JSON output, fixed label set, fallback to REVIEW on any parse error or timeout.
**7. Blockchain.** Category/vendor rules are enforced in the contract via bitmap/allowlist; semantic output is not on-chain.
**8. AI.** Classification and rationale only. **We do not claim an LLM can prove intent.** It can mislabel, be manipulated by crafted descriptions, and drift between model versions.
**9. Security.** Prompt-injection hardening: the classifier sees *structured fields + quoted text* and is told the text is untrusted; output schema-validated; the vendor's own description is not trusted for category (category comes from the registry).
**10. Example.** Vendor description "Premium bundle: 4K streaming + data tips!" → registry category ENTERTAINMENT → BLOCK, even though the text mentions "data".
**11. Output.** `{scopeLabel, deterministicResult, aiScore, finalEffect}`.
**12. Round 1.** MUST BUILD deterministic layer; LLM layer as a simple call with a fixed prompt; labelled "advisory".
**13. Future.** Fine-tuned classifier; per-org taxonomies; red-team test sets; UNSPSC-style product codes.

---

### FEATURE 4 — Delegation Lineage Graph

**1. What.** A visual graph of the complete chain of authority: Owner → Agent A → Agent B → (Agent C).
**2. Why.** "Who authorized this?" must be answerable in seconds.
**3. Problem.** Per-agent logs do not form a chain; incidents become archaeology.
**4. Interaction.** Click any node to see agent identity, parent, delegation time, delegated permissions, budget allocated/spent/remaining, expiry, mandate reference (hash), status, revocation. Click any transaction to highlight its path to the owner. Red node = blocked attempt; grey = revoked/expired.
**5. Workflow.** Indexer ingests `MissionCreated`, `Delegated`, `Revoked`, `Spent` events → `delegations` table → API `/lineage/:missionId` returns nodes+edges → frontend renders (React Flow or D3 tree).
**6. Implementation.** Graph = tree (each mission has one parent); `parentMissionId` column; recursive CTE for subtree; node status computed from on-chain `isActive`.
**7. Blockchain.** Source of truth is `Delegated(parentId, childId, ...)` events and on-chain `parentOf[childId]`.
**8. AI.** None.
**9. Security.** Graph is a *view*; authority is enforced elsewhere. Show "last verified on-chain at block N" to prevent stale display.
**10. Example / sample graph:**

```mermaid
flowchart TD
    O["Owner: Acme wallet 0xOWN"] -->|"Capsule #10: 5000 DemoUSD, depth max 1, exp 48h"| A["Agent A, ACTIVE, spent 0"]
    A -->|"Delegation #11: 1500, CleanCo only, no redelegate"| B["Agent B, ACTIVE, spent 1400"]
    B -.->|"Attempt: StreamFlix 1500 BLOCKED"| X["Blocked event dec_8f31"]
    A -->|"Delegation #12: 800, DataFix only"| C["Agent C, REVOKED"]
```

**11. Output.** JSON `{nodes:[{id,agent,parent,budget,spent,expiresAt,status}],edges:[...],asOfBlock}`.
**12. Round 1.** MUST BUILD (simple tree, 3 nodes, click-through panel). SKIP: layout polish, large graphs.
**13. Future.** Time-slider replay; cross-organization lineage; export as signed evidence bundle.

---

### FEATURE 5 — Cascading Revocation

**1. What.** When the owner (or a parent) revokes an authority, all descendants lose it.
**2. Why.** Otherwise an agent can keep operating through previously delegated children.
**3. Problem.** Revocation that must touch N children is slow, expensive and racy.
**4. Interaction.** Owner clicks *Revoke* on any node → UI previews impact ("This revokes Agent A and 2 descendants; 1 pending escrow will be paused") → wallet confirm → graph turns grey.
**5. Workflow.**
1. Owner calls `revoke(missionId)`; contract sets `revoked[missionId] = true`, emits `Revoked`.
2. **Lazy cascade (design decision):** descendants are *not* iterated. `isActive(id)` walks `parentOf` up to ≤ maxDepth+1 ancestors (bounded, e.g. ≤ 4) and returns false if any ancestor is revoked, expired or suspended.
3. Every `spend`/`delegate`/`fund` calls `isActive` **at execution time**.
4. Pending (Funded, not yet Submitted/Completed) escrows linked to revoked missions can be *frozen* (release requires owner explicit action) and the owner may refund after expiry per contract rules.
5. Backend indexer marks the subtree revoked for display and Black Box.
**6. Implementation.** `mapping(uint256 => uint256) parentOf; mapping(uint256 => bool) revoked;` plus `function isActive(uint256 id) public view returns (bool)` with bounded loop. O(depth) not O(descendants).
**7. Blockchain.** State + event.
**8. AI.** None (Immune System may *suggest* revocation).
**9. Security / honesty.** Race condition: a spend tx mined in the same block *before* the revoke tx still succeeds. Mitigation: tight check at execution; short expiries; low per-tx caps; escrow release gated. **Funds already released from escrow or transferred cannot be recovered by the contract.** Revocation stops *new* actions only; it can freeze *unreleased* escrow.
**10. Example.** Owner revokes #11 (Agent A's capsule) → #12 (Agent B) is inactive instantly; Agent B's pending proposal returns `ANCESTOR_REVOKED`.
**11. Output.** `Revoked` event, updated graph, list of impacted missions/escrows.
**12. Round 1.** MUST BUILD lazy ancestor check + `revoke` + demo of blocked post-revoke spend.
**13. Future.** Selective sub-tree revoke without parent; revocation registry other protocols can read; timelocked revocation with guardian co-sign.

```mermaid
sequenceDiagram
    participant O as Owner
    participant R as MissionRegistry
    participant E as Escrow
    participant G as Guardian
    participant B as AgentB
    O->>R: revoke(missionA)
    R-->>O: Revoked(missionA)
    B->>G: propose spend under missionB
    G->>R: isActive(missionB)
    R-->>G: false (ancestor revoked)
    G-->>B: BLOCK ANCESTOR_REVOKED
    B->>E: fund attempt with old attestation
    E->>R: authorizeSpend(missionB)
    R-->>E: revert INACTIVE
```

---

### FEATURE 6 — Agent Black Box: tamper-evident audit trail

**1. What.** A reconstructable record of how an action came to be: capsule → delegation chain → proposed action → checks → Guardian decision → approvals → escrow → evidence → evaluation → payout/tx hash → revocations.
**2. Why.** Accountability, debugging, disputes, compliance.
**3. Problem.** Logs are scattered, mutable and private to one party.
**4. Interaction.** Open any transaction → *Replay* shows an ordered timeline; each step has a "verify" button that recomputes its hash and compares to the on-chain anchor.
**5. Workflow.**
1. Every significant event creates an `audit_events` row: `{seq, txRef, type, payloadJson, prevHash, eventHash}` where `eventHash = keccak256(prevHash ‖ canonical(payload))` (hash chain per mission).
2. At milestones (created, blocked, funded, completed, revoked) the backend calls `AuditAnchor.anchor(missionId, eventHash)` or relies on contract events already carrying hashes. Batched anchoring is acceptable for cost.
3. Replay UI re-derives hashes and shows green/red.
**6. Implementation.** Postgres append-only table (no UPDATE/DELETE grants), canonical JSON, keccak256; contract events as external anchors.
**7. Blockchain.** On-chain: event logs with hashes (`DecisionAnchored`, `EvidenceSubmitted`, `Settled`, `Revoked`). Off-chain: payloads.
**8. AI.** Optional "explain this timeline in plain English" summary (labelled as AI summary, not evidence).
**9. Privacy.** No private prompts, documents, personal data or business instructions on-chain. Only hashes and enums. **What can be independently verified:** that a given payload existed no later than the anchor block and was not altered since. **What still depends on ProofPay's off-chain system:** completeness (we could omit an event before anchoring) and the truthfulness of what was logged. Mitigation: anchor *before* the action executes, require attestation hash in the tx, and keep events append-only; roadmap: third-party log witnesses.
**10. Example.** Replaying the blocked StreamFlix attempt shows the intent hash, rule results, Guardian decision, and an anchor tx hash on BaseScan.
**11. Output.** Timeline JSON + "verified ✓ / mismatch ✗".
**12. Round 1.** MUST BUILD hash chain + on-chain event anchors + simple replay timeline. SKIP: batch merkle anchoring (nice-to-have).
**13. Future.** Merkle batching, public verifier CLI, export to SIEM, auditor roles with view keys.

**Sample audit record:**
```json
{
  "seq": 7, "missionId": 12, "type": "GUARDIAN_DECISION",
  "payload": {"decisionId":"dec_8f31","decision":"BLOCK","reasons":["CATEGORY_ALLOWED","VENDOR_ALLOWED"],"intentHash":"0x9ab..."},
  "prevHash": "0x31c...", "eventHash": "0xa44...",
  "anchor": {"chain":"eip155:84532","tx":"0xTX...","block":123456}
}
```

---

### FEATURE 7 — Evidence-to-Payout Settlement

**1. What.** Escrowed payment that releases against *recorded evidence and acceptance checks*, not the agent's claim of completion. Our escrow is **ERC-8183-shaped** (client funds; provider submits; evaluator completes or rejects; expiry refund) `[V: ERC-8183 draft]`, with ProofPay's authority checks added in front.
**2. Why.** Agents can claim completion falsely or sloppily.
**3. Problem.** Pay-on-claim is unsafe; pay-on-human-review does not scale.
**4. Interaction.** Buyer sees escrow status; provider uploads deliverable; evaluator results appear as checklist (deterministic ✓/✗, LLM opinion, human decision); owner clicks *Release* or *Refund* in wallet.
**5. Workflow.**
1. Buyer (via capsule) defines requirements and `acceptanceCriteria`.
2. Guardian APPROVE → owner confirms → `createJob` + `setBudget` + `fund` (escrow holds DemoUSD).
3. Provider accepts; does work.
4. Provider uploads deliverable to storage (DB/IPFS); `submit(jobId, deliverableHash)`.
5. Evaluation: deterministic checks first (hash matches stored bytes, size, schema, test harness), then evaluator agent (LLM) for qualitative criteria, producing a signed *evaluation report* (hash anchored).
6. Human approval (required in Round 1): owner confirms release.
7. `complete(jobId, reportHash)` → funds to provider; or `reject` → refund; or timeout → `claimRefund`.
8. Black Box logs; reputation updated.
**6. Implementation.** `ProofPayEscrow.sol` with enum `Status {Open, Funded, Submitted, Completed, Rejected, Expired}`; `ReentrancyGuard`, `SafeERC20`; evaluator address = owner wallet (Round 1) with evaluator-agent *recommendation* off-chain.
**7. Blockchain.** Custody, state transitions, hashes, events.
**8. AI.** Evaluator agent: checks qualitative acceptance criteria, produces structured verdict; **advisory** unless the capsule names it as the on-chain evaluator, which Round 1 does not.
**9. Security.** Hash = integrity of bytes, **not** correctness (stated on slide). Evaluator manipulation (malicious deliverable containing prompt injection) → deterministic checks first; evaluator output schema-validated; human confirms; reputation penalty for disputes. Reentrancy guard; pull over push where possible; only the evaluator can complete.
**10. Example.** CleanCo delivers `cleaned.csv`: duplicate_rate 0.004 ✓, row delta 12% ✓, schema ✓ → recommended RELEASE → owner confirms → 1,400 to CleanCo.
**11. Output.** `Completed` event with `jobId`, amount, `deliverableHash`, `reportHash`, tx hash on BaseScan.
**12. Round 1.** MUST BUILD happy path + reject/refund path + timeout function. SIMULATE partial completion (50/50 split) as roadmap slide.
**13. Future.** Partial release by criteria, multiple evaluators with quorum, bonded evaluators, ERC-8004 Validation Registry integration when stable, x402 payment-in-flow.

**Escrow lifecycle sample:**
```json
{"jobId":3,"missionId":12,"client":"0xOWNER","provider":"0xCLEANCO","evaluator":"0xOWNER",
 "budget":"1400","status":"Funded","expiredAt":1764324000,
 "timeline":["Open","Funded","Submitted","Completed"],
 "deliverableHash":"0xd0c...","reportHash":"0xe11..."}
```

```mermaid
sequenceDiagram
    participant B as BuyerAgent
    participant G as Guardian
    participant O as Owner wallet
    participant E as Escrow
    participant P as Provider
    participant V as Evaluator
    B->>G: Intent (amount, vendor)
    G-->>B: APPROVE + attestation
    B->>O: Request confirmation
    O->>E: fund(jobId) human confirms
    E-->>P: Funded event
    P->>E: submit(deliverableHash)
    P->>V: deliverable + evidence
    V->>V: deterministic checks, then LLM review
    V-->>O: report + recommendation
    O->>E: complete(jobId, reportHash) human confirms
    E-->>P: transfer DemoUSD
```

---

### FEATURE 8 — Transaction Time Machine

**1. What.** A dry-run preview of a proposed transaction showing consequences before execution.
**2. Why.** Non-technical owners need to *see* the effect: remaining budget, delegation impact, required approvals.
**3. Problem.** Abstract limits are hard to reason about.
**4. Interaction.** On any proposal: *Preview* shows "Before → After": budget 1,500 → 100; escrow +1,400; approvals needed; violations; verdict SAFE / NEEDS REVIEW / BLOCKED.
**5. Workflow.** Same pure rule functions as Guardian run on `(currentState, proposedDelta)` without writing; optionally `eth_call` simulation of the contract call to confirm it would not revert.
**6. Implementation.** `POST /transactions/simulate`; shares rule engine with Guardian (single source of truth, `dryRun=true`).
**7. Blockchain.** Read-only `eth_call` / viem `simulateContract`.
**8. AI.** None.
**9. Security.** Simulation is **not a guarantee**: state can change before execution (another spend, revocation). UI says "valid as of block N; re-checked at execution." It is a deterministic simulation of known state, not a prediction engine.
**10. Example.** Preview 2,000 to CleanCo → BLOCKED: child remaining is 1,500.
**11. Output.** `{before, after, violations[], approvalsRequired[], verdict, asOfBlock}`.
**12. Round 1.** SHOULD BUILD (near-free once Guardian exists).
**13. Future.** Batch/what-if (change limits and re-run), gas estimate, multi-step plan simulation.

---

### FEATURE 9 — Digital Immune System

**1. What.** Monitoring that flags suspicious agents, pauses affected activity, shows blast radius, and requires fresh authorization.
**2. Why.** Repeated probing and drift are early warning signs.
**3. Problem.** Single decisions are judged in isolation.
**4. Interaction.** Alerts panel: "Agent B: 3 out-of-scope attempts in 5 minutes." Buttons: *Pause agent*, *View blast radius*, *Revoke*, *Dismiss*.
**5. Workflow.** Event stream → rule-based signals: repeated failed checks; out-of-scope attempts; revoked/expired mandate use; unusual amount/velocity vs mission baseline; invalid chain; sudden authorization changes. Score → `flagged` status. Blast radius = subtree of flagged node from lineage graph.
**6. Implementation.** Simple counters/windows in Postgres + a scheduled job; thresholds configurable.
**7. Blockchain.** Optional `suspend(missionId)` call by owner after review.
**8. AI.** Optional anomaly explanation; thresholds themselves are deterministic.
**9. Security / fairness.** **Do not auto-treat children of a flagged parent as malicious.** Distinguish (a) *inherited authority now invalid* (children of a revoked parent lose authority, mechanically) from (b) *evidence of malicious behavior* (the child's own repeated violations). Unaffected siblings continue unless their ancestor is suspended.
**10. Example.** Agent B's 3 blocked attempts → flagged → owner pauses B; A and C unaffected.
**11. Output.** Alert object `{agent, signals[], severity, blastRadius[], recommendedAction}`.
**12. Round 1.** SIMULATE: counters + flag UI with real data from the blocked-attempt demo.
**13. Future.** Cross-org threat intel, learned baselines, automatic temporary holds with owner notification.

---

### FEATURE 10 — Contextual Agent Reputation

**1. What.** Per-skill, evidence-linked performance record, not a star rating.
**2. Why.** Reliability is domain-specific.
**3. Problem.** Global scores hide that a good data cleaner may be a bad procurer.
**4. Interaction.** Agent profile shows categories (e.g., DATA_PROCESSING: 12 jobs, 11 verified deliveries, 0 disputes, 0 policy violations) with links to the underlying Black Box events.
**5. Workflow.** On settlement events, increment category-specific counters: completion, verified delivery, on-time, disputes, unauthorized attempts, evaluator outcomes. Display raw counts and simple rates; no opaque composite.
**6. Implementation.** `reputation_metrics(agent, category, metric, value)` computed from audit events. Optionally publish feedback to ERC-8004 Reputation Registry `[V: giveFeedback exists]`.
**7. Blockchain.** Optional write to ERC-8004 Reputation Registry; otherwise derived from events.
**8. AI.** None for scoring (transparency).
**9. Security.** Sybil resistance: weight feedback by *settled value* and unique funded counterparties; ignore self-dealing (same owner); cold-start shows "No history" not a neutral score; manipulation via wash trades mitigated by minimum job value and counterparty diversity; users can drill to evidence.
**10. Example.** Provider X: DATA_PROCESSING verified 11/12, FINANCIAL_PROCUREMENT: no history.
**11. Output.** Per-category table + links.
**12. Round 1.** SIMULATE (static/seeded numbers clearly labelled), or a simple counter from the demo runs.
**13. Future.** ERC-8004 feedback bridge, staking, third-party validators.

---

### FEATURE 11 — Emergency Authority Kill Switch

**1. What.** Instant suspension of an agent's ability to start *new* financial actions.
**2. Why.** When something looks wrong, speed matters.
**3. Problem.** Revocation is permanent; sometimes you want "freeze now, investigate later".
**4. Interaction.** Big red *Pause* on an agent or mission → wallet confirm → status SUSPENDED. *Resume* requires fresh authentication and (for sensitive capsules) a second approver or cooling-off delay.
**5. Workflow.** `suspend(missionId)` sets `suspended[missionId]=true`; `isActive` treats suspended ancestors as inactive; pending escrows cannot be funded/released without owner action; Black Box logs. `resume` requires owner signature + optional delay.
**6. Implementation.** One flag in `MissionRegistry`; optional `recoveryRole` address and `resumeDelay`.
**7. Blockchain.** State + events.
**8. AI.** None.
**9. Security.** Pause ≠ undo: **it cannot reverse finalized transfers.** Pausing key is high-value (compromise could deny service): owner-only, optional recovery role, cooling-off on resume. Race conditions same as revocation.
**10. Example.** Immune System flags Agent B → owner presses Pause → B's next spend returns `SUSPENDED`.
**11. Output.** `Suspended` event; UI banner.
**12. Round 1.** SHOULD BUILD.
**13. Future.** Hardware-key confirmation, quorum pause by org admins, automatic pause on high-severity flags.

---

### FEATURE 12 — Agent-to-Agent Negotiation Court

**1. What.** A structured dispute process between buyer and provider agents.
**2. Why.** Disagreements (partial work, late delivery, scope changes) are inevitable.
**3. Problem.** Binary "release or refund" is too crude.
**4. Interaction.** *Open dispute* → both sides see the original agreement and evidence → seller responds → evaluator report → rule-based outcome or arbitrator decision → settlement.
**5. Workflow.** States: `Raised → EvidenceWindow → SellerResponse → Evaluation → (RuleOutcome | ArbitratorReview) → Settled`. Rule outcomes handle objective failures (late past deadline → refund; hash mismatch → refund; all deterministic checks pass → release). Subjective cases go to a designated human arbitrator.
**6. Implementation.** `disputes` table + escrow state `Disputed` (roadmap extension).
**7. Blockchain.** Escrow freeze on dispute; arbitrator-signed resolution calls `resolve(jobId, splitBps)`.
**8. AI.** Evaluator may summarize evidence; **no claim that AI resolves subjective disputes without oversight**.
**9. Security.** Arbitrator trust assumption; dispute spam (bond/min size); evidence integrity via hashes.
**10. Example.** Provider delivered 70% of rows by deadline → rule: partial → arbitrator sets 70/30 split.
**11. Output.** `Resolved(jobId, split, rationaleHash)`.
**12. Round 1.** ROADMAP (one slide + state diagram). Do not build.
**13. Future.** Decentralized arbitrator pools, appeal rounds, precedent library.

---

## 6. How the features work together

### 6.1 Happy path: Acme buys data cleaning

| # | Step | Feature(s) used | Human involved? |
|---|---|---|---|
| 1 | Owner connects MetaMask (Base Sepolia) | Wallet | yes |
| 2 | Owner selects/registers Agent A (ERC-8004 identity minted or linked) | Identity | yes |
| 3 | Backend verifies agent: registered ID, controlling wallet signs a challenge | Identity | no |
| 4 | Owner creates and signs Mission Capsule #10 | **F1** | yes |
| 5 | Agent A (LangGraph) searches `ServiceRegistry`/marketplace, compares CleanCo vs DataFix vs StreamFlix | AI agent | no |
| 6 | Agent A delegates sub-task to Agent B with Delegation #11 (1,500; CleanCo only) | **F1, F4** | no (within capsule) |
| 7 | Agent B proposes: pay CleanCo 1,400 | Intent | no |
| 8 | Guardian evaluates | **F2, F3** | no |
| 9 | Time Machine preview shown | **F8** | yes (reads) |
| 10 | Owner confirms funding in wallet (required) | Human approval | yes |
| 11 | `fund` → escrow holds 1,400 DemoUSD | **F7** | wallet confirm |
| 12 | CleanCo (provider agent) does the job | external agent | no |
| 13 | Deliverable hash + file recorded; `submit` | **F7** | no |
| 14 | Deterministic checks then evaluator agent | **F7** | no |
| 15 | Owner confirms release | Human approval | yes |
| 16 | Funds released, tx on BaseScan | **F7** | wallet confirm |
| 17 | Black Box timeline complete and verifiable | **F6** | no |
| 18 | Reputation counters updated | **F10** | no |
| 19 | Owner opens lineage graph, sees full chain | **F4** | yes |

### 6.2 Attack path: Agent B goes out of scope

1. Agent A holds capsule #10; delegated #11 to Agent B (1,500, CleanCo only, no redelegation).
2. Agent B (prompt-injected by a vendor page) proposes StreamFlix 1,500.
3. Guardian: `CATEGORY_ALLOWED` fails, `VENDOR_ALLOWED` fails → **BLOCK**. Scope Drift shows OUT OF SCOPE (AI similarity 0.12 is advisory only).
4. Black Box records `GUARDIAN_DECISION` with hash chain and anchor.
5. Immune System counts attempt 1 of 3 (second attempt: tries re-delegating to Agent C → `DELEGATION_NOT_ALLOWED`).
6. Owner opens lineage graph, sees B's blocked attempts, hits **Revoke #11**.
7. `isActive(#11)=false`; any descendant is inactive; B's later attempt with an old attestation **reverts on-chain**.
8. Agent A continues its own legitimate path under #10 (unaffected) → legitimate workflow is preserved.
9. No new unauthorized payment can occur. Funds in already-released escrows are *not* recoverable (stated explicitly).

### 6.3 Complete transaction sequence

```mermaid
sequenceDiagram
    autonumber
    actor Owner
    participant UI as Frontend
    participant API as Backend and Guardian
    participant AG as Agent orchestrator
    participant MR as MissionRegistry
    participant ES as Escrow
    participant BB as Black Box
    Owner->>UI: Create mission, sign EIP-712
    UI->>API: POST /missions (capsule, signature)
    API->>MR: createMission(hash, limits)
    MR-->>API: MissionCreated
    API->>BB: log CREATED
    AG->>API: Intent signed by agent wallet
    API->>MR: read status, spent, ancestors
    API->>API: deterministic checks, scope classifier
    API->>BB: log DECISION
    API-->>UI: APPROVE + attestation
    Owner->>UI: Confirm
    UI->>ES: fund(intent, agentSig, guardianSig) via wallet
    ES->>MR: authorizeSpend(missionId, amount, service)
    MR-->>ES: ok
    ES-->>API: Funded event
    API->>BB: log FUNDED + anchor
    AG->>ES: provider submit(deliverableHash)
    API->>API: evaluate deliverable
    Owner->>ES: complete(jobId, reportHash) via wallet
    ES-->>API: Completed event
    API->>BB: log SETTLED + anchor
```

---

## 7. System architecture

### 7.1 High-level architecture

```mermaid
flowchart LR
    subgraph OFFCHAIN["Off-chain"]
        U["Owner"] --> FE["Frontend: React, Tailwind, viem"]
        FE --> API["Backend API: FastAPI or Express"]
        API --> DB[("PostgreSQL")]
        API --> MCS["Mission Capsule service"]
        API --> GRD["Guardian policy engine"]
        GRD --> SDD["Scope drift detector: LLM advisory"]
        API --> DLG["Delegation manager"]
        API --> REP["Reputation service"]
        API --> EVA["Evidence evaluator agent"]
        API --> AUD["Audit and Black Box service"]
        API --> IDS["Agent identity service"]
        ORCH["Agent orchestration: LangGraph, Python"] --> API
        EXT["External provider agents"] --> API
        IDX["Event indexer"] --> DB
    end
    subgraph ONCHAIN["On-chain: Base Sepolia"]
        W["Wallet: MetaMask"]
        MR["MissionRegistry"]
        ES["ProofPayEscrow"]
        SR["ServiceRegistry"]
        TK["DemoUSD ERC-20"]
        ID["ERC-8004 Identity Registry"]
    end
    FE <--> W
    W --> MR
    W --> ES
    ES --> MR
    ES --> TK
    MR --> SR
    IDS --> ID
    GRD -. "reads" .-> MR
    IDX -. "events" .-> MR
    IDX -. "events" .-> ES
    AUD -. "anchor hashes" .-> MR
    EXT --> ES
```

### 7.2 Component specifications

| Component | Responsibilities | Inputs | Outputs | Dependencies | Storage | Security | Failure handling |
|---|---|---|---|---|---|---|---|
| **Frontend** | Wallet connect, forms, graphs, replay | User input, API JSON, chain reads | Signed typed data, txs | viem, wallet | none sensitive | EIP-712 shown clearly; no keys | Show tx pending/failed; retry |
| **Backend API** | AuthN/Z, orchestration, validation | REST calls | JSON | DB, chain RPC | Postgres | SIWE auth, rate limits, input validation | Idempotency keys; 5xx with request IDs |
| **Agent identity service** | Register/verify agents; challenge-response | agentId, wallet sig | verified flag | ERC-8004 registry | `agents` | nonce challenge, wallet binding | Unverified → no mandates |
| **Mission Capsule service** | Validate, canonicalize, hash, store capsules | capsule JSON | hash, record | DB | `mission_capsules` | schema validation, signature check | Reject partial writes (tx) |
| **Guardian** | Rule evaluation, attestations | Intent + state | decision + attestation | MCS, chain, DB, SDD | `policy_decisions` | signer key in KMS/env; attestations expire | Fail closed: error ⇒ REVIEW/BLOCK, never APPROVE |
| **Scope drift detector** | Semantic classification | text + scope | label, score | LLM API | logs | untrusted-text prompt design | Timeout ⇒ REVIEW |
| **Delegation manager** | Build/validate delegation records | parent id, child params | signed record | Guardian rules, chain | `delegations` | attenuation rules, agent signature | Contract revert surfaced |
| **Reputation service** | Compute counters | audit events | metrics | DB | `reputation_metrics` | wash-trade filters | Recompute from events |
| **Evidence evaluator** | Check deliverables | file, criteria | report + hash | LLM, sandbox | `deliverables` | sandboxed parsing, size caps | Inconclusive ⇒ human |
| **Black Box service** | Hash-chained logging, anchoring | events | audit rows, anchors | chain | `audit_events` | append-only DB role | Queue and retry anchors |
| **Event indexer** | Mirror contract events | logs | DB rows | RPC | DB | confirmations ≥ N | Re-scan from block |
| **Smart contracts** | Hard enforcement, custody | txs | state, events | OZ | chain | see 7.5 | revert with typed errors |

### 7.3 On-chain vs off-chain

| Concern | On-chain | Off-chain | Why |
|---|---|---|---|
| Escrow custody and state | ✔ | | Neutral custody |
| Final settlement | ✔ | | Verifiable payout |
| Budget, expiry, revocation status | ✔ | | Providers/third parties need shared truth |
| Delegation parent link and attenuation | ✔ | | Cannot be bypassed by a faulty backend |
| Category/vendor limits | ✔ (bitmap/allowlist) | | Hard enforcement |
| Capsule hash, evidence hash, anchors | ✔ | | Integrity anchors, tiny gas |
| Capsule text, task details, files | | ✔ | Privacy, size, gas |
| Natural-language scope analysis | | ✔ | LLMs cannot run on-chain |
| Agent orchestration | | ✔ | Runtime logic |
| Reputation analytics, dashboards, indexing | | ✔ | Cost/performance |
| Rich explanations, simulations | | ✔ | UX |

Trade-offs: gas (each on-chain check costs; keep loops bounded), privacy (hashes only), performance (Guardian pre-checks avoid failed txs), security (contract is last line), verifiability (hashes allow later proof).

```mermaid
flowchart TB
    subgraph ON["On-chain (verifiable by anyone)"]
        a1["Mission limits and status"]
        a2["Delegation parent links"]
        a3["Escrow balances and states"]
        a4["Hash anchors: capsule, decision, evidence, report"]
    end
    subgraph OFF["Off-chain (trust assumptions documented)"]
        b1["Capsule text and acceptance criteria"]
        b2["Guardian reasoning and AI classifier"]
        b3["Deliverable files and evaluation details"]
        b4["Dashboards, reputation, indexer"]
    end
    b1 -- "keccak256 hash" --> a4
    b2 -- "signed attestation" --> a3
    b3 -- "deliverable hash" --> a4
    a1 -- "events" --> b4
    a3 -- "events" --> b4
```

### 7.4 Smart-contract architecture (kept deliberately small)

Round 1 uses **3 custom contracts + 1 token + reuse of ERC-8004**. Merging modules reduces cross-contract risk and test time.

| Contract | Purpose | Key state | Key functions | Events | Access control |
|---|---|---|---|---|---|
| `MissionRegistry` (merges AuthorizationManager, DelegationManager, RevocationManager, PolicyEnforcer) | Mandates, delegation, revocation, spend authorization | `missions[id]`, `parentOf`, `revoked`, `suspended`, `spent`, `allocatedToChildren` | `createMission`, `delegate`, `revoke`, `suspend`, `resume`, `isActive`, `authorizeSpend` | `MissionCreated`, `Delegated`, `Revoked`, `Suspended`, `Spent` | owner for revoke/suspend; escrow-only for `authorizeSpend`; agent signature for `delegate` |
| `ProofPayEscrow` (merges EscrowManager, EvidenceRegistry) | ERC-8183-shaped job escrow with evidence hashes | `jobs[id]`, status, hashes | `createJob`, `setBudget`, `fund`, `submit`, `complete`, `reject`, `claimRefund` | `JobCreated`, `Funded`, `Submitted`, `Completed`, `Rejected`, `Refunded` | role checks (client/provider/evaluator) |
| `ServiceRegistry` | Binds providers/services to **categories** | `service[id] = {provider, category, active}` | `register`, `setActive` | `ServiceRegistered` | admin (team) in prototype |
| `DemoUSD` | ERC-20 test token with faucet | OZ ERC20 | `mint` (testnet faucet) | Transfer | open or capped faucet |
| ERC-8004 Identity Registry (external) | Agent identity (ERC-721) | `agentId → URI, wallet` | `register`, `setAgentWallet` | per spec | per spec |

#### Pseudocode (essential functions)

```solidity
struct Mission {
  address owner; address agent; bytes32 capsuleHash;
  uint128 budget; uint128 spent; uint128 allocated; // allocated = sum of child budgets
  uint64 expiresAt; uint8 depth; uint8 maxDepth;
  uint32 categoryBitmap; uint128 childBudgetCap; uint128 humanApprovalAbove;
  uint256 parentId; bool delegationAllowed;
}

function createMission(Mission calldata m, bytes calldata ownerSig) external {
  require(verifyEIP712(m, ownerSig) == m.owner, "BAD_SIG");
  require(m.expiresAt > block.timestamp, "EXPIRED");
  id = ++nextId; missions[id] = m; parentOf[id] = 0;
  emit MissionCreated(id, m.owner, m.agent, m.capsuleHash);
}

function delegate(uint256 parentId, Mission calldata c, bytes calldata parentAgentSig) external {
  Mission storage p = missions[parentId];
  require(isActive(parentId), "PARENT_INACTIVE");
  require(p.delegationAllowed && p.depth < p.maxDepth, "DELEGATION_NOT_ALLOWED");
  require(c.budget <= p.childBudgetCap, "CHILD_CAP");
  require(c.budget <= p.budget - p.spent - p.allocated, "PARENT_BUDGET");
  require(c.expiresAt <= p.expiresAt, "EXPIRY");
  require((c.categoryBitmap & ~p.categoryBitmap) == 0, "CATEGORY_WIDENING");
  require(verifyEIP712(c, parentAgentSig) == p.agent, "BAD_DELEGATION_SIG");
  p.allocated += c.budget;
  id = ++nextId; missions[id] = c; missions[id].depth = p.depth + 1; parentOf[id] = parentId;
  emit Delegated(parentId, id, c.agent, c.budget);
}

function isActive(uint256 id) public view returns (bool) {
  for (uint8 i = 0; i <= MAX_DEPTH_GLOBAL; i++) {          // bounded loop, MAX_DEPTH_GLOBAL = 3
    Mission storage m = missions[id];
    if (revoked[id] || suspended[id] || block.timestamp >= m.expiresAt) return false;
    if (parentOf[id] == 0) return true;
    id = parentOf[id];
  }
  return false; // depth overflow guard
}

function authorizeSpend(uint256 id, uint256 amount, uint256 serviceId) external onlyEscrow {
  require(isActive(id), "INACTIVE");
  Mission storage m = missions[id];
  Service memory s = services.get(serviceId);
  require(s.active && (m.categoryBitmap & (1 << s.category)) != 0, "CATEGORY");
  require(m.spent + amount <= m.budget, "BUDGET");
  m.spent += amount;
  // roll-up for ancestors is accounted via 'allocated' at delegation time
  emit Spent(id, serviceId, amount);
}

// Escrow.fund: verifies three signatures and consumes nonce
function fund(Intent calldata i, bytes calldata agentSig, Attestation calldata a, bytes calldata gSig) external nonReentrant {
  require(msg.sender == missions.ownerOf(i.missionId), "HUMAN_CONFIRM_REQUIRED"); // owner wallet confirms
  require(verify(i, agentSig) == missions.agentOf(i.missionId), "BAD_AGENT_SIG");
  require(verify(a, gSig) == guardian && a.intentHash == hash(i) && a.decision == APPROVE && block.timestamp <= a.validUntil, "BAD_ATTESTATION");
  require(!usedNonce[i.nonce], "REPLAY"); usedNonce[i.nonce] = true;
  missions.authorizeSpend(i.missionId, i.amount, i.serviceId);
  token.safeTransferFrom(msg.sender, address(this), i.amount);
  jobs[i.jobId].status = Funded;
  emit Funded(i.jobId, i.missionId, i.amount);
}
```

| Contract | Main threats | Mitigations |
|---|---|---|
| MissionRegistry | Forged capsule; budget double-spend; unbounded loops; wrong-owner revoke | EIP-712 sigs; spent/allocated accounting; bounded depth; `onlyOwner` |
| Escrow | Reentrancy; unauthorized release; replayed attestation | `ReentrancyGuard`, SafeERC20, role checks, nonce+deadline |
| ServiceRegistry | Fake category labels | Admin-curated in prototype; roadmap: staked registry |
| Guardian signer | Key leak | Testnet only; rotate; roadmap: multi-guardian |

### 7.5 Identity and standards: implemented vs compatible vs future

| Standard | Status | What we do | Claim allowed |
|---|---|---|---|
| **EIP-712** typed signatures | Final, widely used | Capsule, intent, attestation, delegation signing | "Implemented" |
| **ERC-20 / OpenZeppelin** | Final | DemoUSD, SafeERC20 | "Implemented" |
| **ERC-8004** (Trustless Agents, Draft) `[V]` | Draft; identity + reputation registries deployed, validation registry reworked `[V]` | Register agents via Identity Registry on testnet; optional feedback to Reputation Registry | "Uses ERC-8004 identity registry" *only if wired*; never "compliant" |
| **ERC-8183** (Agentic Commerce, Draft) `[V]` | Draft; no canonical deployment `[V]` | Our escrow mirrors Open→Funded→Submitted→Completed/Rejected/Expired and `createJob/setBudget/fund/submit/complete/reject/claimRefund` | "ERC-8183-shaped / inspired" |
| **ERC-7710 / 7715** delegation and permissions `[V: MetaMask docs]` | Experimental in MetaMask toolkit | Studied; our `MissionRegistry.delegate` is a purpose-built, simpler analogue | "Design-compatible concept"; optional future integration |
| **W3C VC Data Model 2.0 / DID Core** | W3C Recommendations | Capsule exportable as VC-style JSON with `did:pkh` issuer | "Compatible representation (roadmap for full)" |
| **ERC-1271** | Final | Contract-wallet owners (future) | Roadmap |
| **Google AP2 mandates** `[V]` | Open protocol | Conceptual alignment (Intent Mandate ≈ Mission Capsule) | "Inspired by; interoperability roadmap" |
| **x402** `[V]` | Open protocol | Possible payment-in-flow for provider APIs | Roadmap |

ERC-8004 testnet registry addresses appear in third-party README material (`strands-erc8004`) `[V]`; **verify the exact address and chain against the official `erc-8004/erc-8004-contracts` repository before use.** Do not hard-code from this document.

### 7.6 Database schema

```mermaid
erDiagram
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ AGENTS : registers
    AGENTS ||--o{ AGENT_CREDENTIALS : has
    USERS ||--o{ MISSION_CAPSULES : creates
    MISSION_CAPSULES ||--o{ DELEGATION_RECORDS : parent_of
    MISSION_CAPSULES ||--o{ TRANSACTIONS : authorizes
    TRANSACTIONS ||--o| ESCROW_RECORDS : funds
    ESCROW_RECORDS ||--o{ DELIVERABLES : receives
    DELIVERABLES ||--o{ EVIDENCE_REFS : supported_by
    TRANSACTIONS ||--o{ POLICY_DECISIONS : evaluated_by
    MISSION_CAPSULES ||--o{ AUDIT_EVENTS : logs
    AGENTS ||--o{ REPUTATION_METRICS : accumulates
    ESCROW_RECORDS ||--o{ DISPUTES : may_have
    USERS {
        uuid id PK
        text display_name
    }
    WALLETS {
        uuid id PK
        uuid user_id FK
        text address
        int chain_id
    }
    AGENTS {
        uuid id PK
        uuid owner_user_id FK
        int erc8004_agent_id
        text agent_wallet
        text name
        text status
    }
    AGENT_CREDENTIALS {
        uuid id PK
        uuid agent_id FK
        text type
        text proof_ref
    }
    MISSION_CAPSULES {
        uuid id PK
        bigint onchain_mission_id
        uuid agent_id FK
        jsonb capsule_json
        text capsule_hash
        text status
        timestamptz expires_at
    }
    DELEGATION_RECORDS {
        uuid id PK
        bigint parent_mission_id
        bigint child_mission_id
        jsonb record_json
        text parent_signature
    }
    TRANSACTIONS {
        uuid id PK
        uuid mission_id FK
        text intent_hash
        numeric amount
        text status
        text tx_hash
    }
    ESCROW_RECORDS {
        uuid id PK
        uuid transaction_id FK
        bigint job_id
        text state
    }
    DELIVERABLES {
        uuid id PK
        uuid escrow_id FK
        text file_ref
        text sha256_hash
    }
    EVIDENCE_REFS {
        uuid id PK
        uuid deliverable_id FK
        text kind
        text hash
    }
    POLICY_DECISIONS {
        uuid id PK
        uuid transaction_id FK
        text decision
        jsonb checks_json
    }
    AUDIT_EVENTS {
        bigint seq PK
        uuid mission_id FK
        text type
        jsonb payload
        text prev_hash
        text event_hash
        text anchor_tx
    }
    REPUTATION_METRICS {
        uuid id PK
        uuid agent_id FK
        text category
        text metric
        numeric value
    }
    DISPUTES {
        uuid id PK
        uuid escrow_id FK
        text state
        text resolution_hash
    }
```

Key relationships: a mission is a **tree** (each child has one parent); every transaction links to the mission that authorized it, so tracing to the owner is a recursive query up `delegation_records`; `audit_events` is append-only and hash-chained per mission.

### 7.7 API design (proposed interfaces, not existing endpoints)

All endpoints require SIWE-session auth unless noted; all inputs validated; mutating calls take an `Idempotency-Key`.

| Endpoint | Request (key fields) | Response | Auth / validation |
|---|---|---|---|
| `POST /agents/register` | `{name, agentWallet, metadataUri}` | `{agentId, challenge}` | owner session; wallet must sign challenge |
| `GET /agents/:id` | — | profile, status, reputation summary | session |
| `POST /missions` | `{capsule, ownerSignature}` | `{missionId, capsuleHash, txHash}` | owner; schema + signature + limits sanity |
| `GET /missions/:id` | — | capsule (owner-only full), status, chain | owner/agent |
| `POST /missions/:id/sign` | `{signature}` | updated status | owner |
| `POST /delegations` | `{parentMissionId, child:{...}, parentAgentSignature}` | `{childMissionId, txHash}` or `{violations[]}` | parent agent; attenuation check |
| `POST /transactions/simulate` | `{missionId, vendor, serviceId, amount}` | `{before, after, verdict, violations, asOfBlock}` | session |
| `POST /guardian/evaluate` | `{intent, agentSignature}` | `{decision, checks, attestation?}` | agent signature; nonce |
| `POST /escrow/create` | `{missionId, intentHash, provider, evaluator, expiry}` | `{jobId, unsignedTx}` | owner; requires APPROVE |
| `POST /evidence/submit` | `{jobId, fileRef or file, sha256}` | `{deliverableHash, anchorTx}` | provider; size/type limits |
| `POST /settlement/evaluate` | `{jobId}` | `{checks, llmOpinion, recommendation, reportHash}` | system/owner |
| `POST /revocations` | `{missionId, reason}` | `{impact:{missions[],escrows[]}, unsignedTx}` | owner; fresh auth |
| `GET /audit/:transactionId` | — | ordered events + verification flags | owner/auditor |
| `GET /reputation/:agentId` | `?category=` | per-category counts with evidence links | public |
| `POST /disputes` | `{jobId, reason, evidenceRefs[]}` | `{disputeId}` | buyer/provider |

Example request/response:

```http
POST /guardian/evaluate
{ "intent": {"missionId":12,"serviceId":9,"vendor":"0xSTREAMFLIX","amount":"1500","nonce":88,"deadline":1764203600},
  "agentSignature": "0x..." }

200 OK
{ "decision":"BLOCK",
  "reasons":[{"rule":"CATEGORY_ALLOWED","message":"Entertainment is not allowed for this mission."}],
  "auditEventId": 7 }
```

---

## 8. Security, trust and failure handling

### 8.1 Principles

- AI is not a substitute for cryptographic authorization.
- A valid wallet signature proves key control, not real-world identity.
- A hash proves integrity of referenced data, not correctness of its contents.
- A testnet demo is not production security.
- Contracts cannot reverse finalized transfers.
- Off-chain policy engines add trust assumptions that we document (8.3).
- Private prompts and business data stay off-chain.

### 8.2 Threat model

| Threat | Attack scenario | Impact | Prevention | Detection | Recovery | ProofPay can / cannot guarantee |
|---|---|---|---|---|---|---|
| Compromised agent | Prompt injection makes Agent B buy unrelated item | Out-of-scope spend attempt | Category/vendor/budget limits on-chain; Guardian | Blocked attempts, Immune System | Revoke/suspend | **Can** cap loss to remaining mission budget; **cannot** stop in-scope bad purchases |
| Stolen agent key | Attacker signs intents as Agent B | Spend within B's remaining limits | Small budgets, short expiry, owner confirm on every fund move | Anomaly signals | Revoke; rotate agent wallet | Cap exposure; **cannot** prevent use inside the cap |
| Stolen owner key | Attacker signs capsules/revokes | Full mission authority | Wallet hygiene; hardware wallets; recovery role (roadmap) | Alerts | Out of scope in R1 | **Cannot** protect against owner-key loss |
| Forged identity | Fake agent claims ERC-8004 ID | Impersonation | Challenge-response with registered wallet | Mismatch checks | Deny | Proves wallet control, not real-world identity |
| Unauthorized delegation | Agent A grants B more than it has | Authority inflation | `delegate()` attenuation rules | Reverts | N/A | Can guarantee on-chain rules |
| Budget manipulation | Double-spend across siblings | Over-allocation | `allocated` accounting | Invariant tests | Fix + redeploy (testnet) | Can via invariants |
| Replay | Reuse old intent/attestation | Duplicate spend | Nonces, deadlines, domain separation | Nonce reuse events | N/A | Can |
| Expired mandate | Late spend | Unauthorized | `isActive` expiry check on every spend | Reverts | N/A | Can |
| Revocation race | Spend mined before revoke | One extra spend | Short expiries, per-tx caps, gated release | Block ordering analysis | Freeze unreleased escrow | **Cannot** undo mined spend |
| Reentrancy | Malicious token/provider callback | Drain | `nonReentrant`, checks-effects-interactions, DemoUSD only | Fuzz tests | Pause | Reduced, not eliminated |
| Unauthorized escrow release | Provider calls `complete` | Theft | Role checks | Events | N/A | Can |
| Malicious deliverable | File with prompt-injection or malware | Evaluator fooled/host compromised | Sandboxed parse, deterministic checks first, human confirm | Evaluator disagreement | Reject/refund | Hash ≠ quality |
| False evaluator result | Evaluator colludes/manipulated | Wrong payout | Human release in R1; quorum roadmap | Dispute rates | Dispute process | **Cannot** guarantee evaluator truth |
| Oracle/external failure | LLM or RPC down | Stalled decisions | Fail closed to REVIEW; retries | Health checks | Manual review | Availability not guaranteed |
| Database compromise | Attacker edits capsules/logs | Tampering | Hash commitments on-chain; append-only roles | Hash-chain verification fails | Restore from anchors | Tampering detectable, not preventable; completeness depends on backend |
| AI prompt injection | Vendor text hijacks classifier | Misclassification | Registry-bound category; structured prompts; AI cannot approve | Classifier-vs-rule disagreement | Review | AI is advisory by design |
| Malicious tool calls | Agent invokes unsafe tool | Data leak | Tool allowlists in orchestrator | Tool logs | Revoke | Out of ProofPay's core scope |
| Sybil agents | Many fake agents farm reputation | Rep inflation | Value-weighted, counterparty-diverse metrics | Graph analysis | Discount | Reduced, not eliminated |
| Reputation manipulation | Wash trades | Misleading scores | Min job size; same-owner exclusion | Pattern checks | Recompute | Heuristic |
| Frontend spoofing | Fake UI asks to sign | Blind signing | Typed-data display; domain separation; verified URL | User reports | N/A | Limited |
| Tx failure | Out of gas/reverted | Stuck flow | Retry, idempotency, state machine | Indexer | Re-run | Not a security issue |

### 8.3 Trust assumptions (document honestly)

1. **Guardian signer** is trusted to evaluate soft rules; hard rules are re-enforced on-chain.
2. **Backend** stores private text and could omit log events before anchoring (completeness gap).
3. **ServiceRegistry admin** assigns categories in prototype.
4. **Evaluator** (human/agent) decides release; hash gives integrity only.
5. **RPC/indexer** availability affects UX not safety.

```mermaid
flowchart LR
    A["Agent intent"] --> B["Layer 1: Guardian rules and AI advice"]
    B --> C["Layer 2: Owner wallet confirmation"]
    C --> D["Layer 3: Contract hard checks: budget, scope, expiry, revocation"]
    D --> E["Layer 4: Escrow release gated by evidence and evaluator"]
    E --> F["Layer 5: Black Box hash anchors and kill switch"]
```

---

## 9. Differentiation and competitive landscape

Written from the view of a skeptical judge. **Rule: we never claim "first". Our claim is an integrated lifecycle with a control experience a non-expert can follow.** Competitor statements below are limited to what the cited sources say; "not seen in sources read" means *we did not find it in the material we read*, not that it does not exist. Re-verify before putting any cell on a slide.

### 9.1 Category comparison (generic categories)

| Capability | Traditional escrow | Agent wallet (generic) | Identity framework (e.g. ERC-8004) | Basic marketplace | **ProofPay (design)** |
|---|---|---|---|---|---|
| Agent identity | ✗ | ◐ (key-based address) | ✔ | ◐ (platform account) | ✔ (reuses ERC-8004) |
| Task-specific authority | ✗ | ◐ (varies; limits often per wallet) | ✗ (payments out of scope `[V]`) | ✗ | ✔ Mission Capsule |
| Delegation restrictions | ✗ | ✗ typical | ✗ | ✗ | ✔ enforced attenuation |
| Scope-drift intervention | ✗ | ✗ typical | ✗ | ✗ | ✔ Guardian + classifier |
| Cascading revocation | ✗ | ◐ (key revocation) | ✗ | ◐ (account ban) | ✔ lazy ancestor check |
| Evidence-linked settlement | ◐ (human-judged) | ✗ | ◐ (validation hooks) | ◐ | ✔ hash + evaluator + human |
| Transaction reconstruction | ◐ (platform logs) | ◐ (chain history) | ◐ | ◐ | ✔ Black Box |
| Human approval | ◐ | varies | ✗ | ◐ | ✔ enforced in demo |

Legend: ✔ designed and central · ◐ partial or varies · ✗ generally absent. **ProofPay's ✔ means "designed"; only MUST-BUILD items will be real in Round 1.**

### 9.2 Named protocols (verify before presenting)

| Capability | Google AP2 `[V]` | MetaMask delegation (ERC-7710/7715) `[V]` | ERC-8183 `[V]` | ERC-8004 `[V]` | x402 `[V]` | ProofPay |
|---|---|---|---|---|---|---|
| Signed user authority for agent | ✔ Intent/Cart/Payment Mandates as VCs | ✔ delegations with caveats | – | – | – | ✔ |
| Task limits (price, time) | ✔ in Intent Mandate | ✔ caveat enforcers | – | – | per-request price | ✔ |
| Redelegation with narrowing | not seen in sources read | ✔ redelegation "potentially applying additional restrictions" | – | – | – | ✔ (+ budget accounting, depth) |
| Cascading revocation | not seen | not verified | – | – | – | ✔ lazy |
| Escrow + evaluator | – | – | ✔ | – | – | ✔ (8183-shaped) |
| Agent identity / reputation | DIDs for credentials | smart accounts | – | ✔ | – | reuse 8004 |
| Audit trail | ✔ "non-repudiable audit trail" | on-chain events | on-chain events | on-chain feedback | settlement records | ✔ Black Box + replay |
| Human-in-loop | ✔ Cart Mandate | ✔ user grants | evaluator may be client | – | – | ✔ enforced |
| Payment rail | cards/etc. | on-chain | ERC-20 | out of scope `[V]` | stablecoin over HTTP | ERC-20 (DemoUSD) |

**Strongest competitors / what they do well:**
1. **AP2 + MetaMask Delegation Framework** (authority and delegation): mature thinking on mandates and caveats, institutional backing (Google; MetaMask).
2. **ERC-8183 ecosystem** (job escrow + evaluator): minimal, composable, hook-extensible. Its own community notes it does not by itself solve evaluator trust, disputes, or identity `[V: CryptoSlate summary of the ERC discussion]`.
3. **ERC-8004** (identity/reputation): portable agent identity and feedback registries.
4. **x402** (payments): frictionless HTTP-native stablecoin payments for agents.

**Honest judge challenge:** *"Couldn't I compose AP2/MetaMask delegation + 8183 + 8004 myself?"* — **Yes, in principle.** ProofPay's contribution is (a) the *specific composition* with a single lifecycle, (b) attenuation + budget accounting + lazy cascading revocation as a coherent policy model, (c) pre-execution Guardian and Time Machine UX, (d) Black Box replay, and (e) a design that a non-expert can operate. We reuse standards where they exist rather than reinvent them.

### 9.3 Why integration is valuable

Each standalone piece answers one question (who is the agent? is it allowed? did it deliver? what happened?). Real incidents span *all four*. A purchase that was in-budget but out-of-scope, delegated improperly, delivered badly and then disputed needs one thread of evidence. Integration also removes N-way custom glue per customer (Section 12.7).

**Differentiation statement:** *Task-specific authority + controlled delegation + pre-execution policy enforcement + evidence-linked settlement + reconstructable audit history, in one lifecycle.*

---

## 10. Dashboard and UX

**Visual direction `[D]`:** calm, high-trust "fintech control room", not a crypto casino. Light neutral surfaces, one accent color, status colors reserved for decisions (green APPROVE, amber REVIEW, red BLOCK). Plain-language first, hex second (hashes behind a "technical details" toggle). One primary action per screen. Large status chips. No decorative charts; every chart answers a decision question. Persistent "TESTNET — DemoUSD, no real value" banner.

| # | Screen | Purpose | Key UI elements | Main action | Info displayed | Loading / failure | Security indicators |
|---|---|---|---|---|---|---|---|
| 1 | Landing | Explain in 10 s | Hero "Authority, not just payment", 3-step visual, demo CTA | Launch demo | Problem, 3 USPs | static | Testnet badge |
| 2 | Wallet connection | Sign in | MetaMask button, network check | Connect | Address, network | wrong-network prompt | SIWE message preview |
| 3 | Agent registration | Create identity | Name, agent wallet, metadata | Register | ERC-8004 ID, verification state | pending tx / revert reason | Wallet-signed challenge |
| 4 | Agent profile | Know the agent | Identity, status, per-category reputation, active missions | View/Pause | Verified badge, history | empty states | Verified vs unverified |
| 5 | Mission Capsule creation | Express authority | Task box, budget, category, vendors, expiry, approval | Sign | Plain-English summary | validation errors inline | Typed-data preview |
| 6 | Permission configuration | Fine-tune delegation | Depth, child cap, re-delegation toggle, warnings | Save | Attenuation preview | invalid combos blocked | Overbroad-permission warnings |
| 7 | Provider discovery | Choose vendor | Provider cards with category, price, reputation | Select | ServiceRegistry data | empty list | Category badge from registry |
| 8 | Transaction proposal | See what agent wants | Amount, vendor, rationale, agent chain | Evaluate | Intent details | evaluating spinner | Intent hash |
| 9 | Guardian decision | Understand verdict | Status chip, failed rules, plain reason, chain | Approve/Reject (REVIEW) | Checks list, AI advisory labelled | fail-closed notice | "AI advisory only" label |
| 10 | Time Machine | Preview consequences | Before→After budget, escrow, approvals | Proceed | Verdict + asOf block | stale-state warning | "Re-checked at execution" |
| 11 | Lineage graph | Who authorized this | Tree, node panel, blocked-attempt markers | Revoke/Pause | Node details | large graph collapse | On-chain verified stamp |
| 12 | Escrow dashboard | Track money | Job cards, state timeline | Open job | Status, amounts, deadlines | RPC lag note | Contract address link |
| 13 | Evidence submission | Provider delivers | Upload, hash display | Submit | SHA-256, size | upload failure retry | Hash shown |
| 14 | Evidence evaluation | Check quality | Checklist ✓/✗, LLM note, recommendation | Accept/Reject | Report hash | evaluator timeout → manual | "Hash ≠ correctness" note |
| 15 | Settlement | Release funds | Amount, recipient, summary | Confirm in wallet | Final checks | tx pending/failed | Wallet confirm required |
| 16 | Agent Black Box | Replay history | Timeline, verify buttons | Verify | Events with hash status | partial log notice | Green/red hash match |
| 17 | Reputation dashboard | Context trust | Category tables, evidence links | Drill-down | Counts and rates | "No history" | Sybil caveat note |
| 18 | Kill switch | Stop now | Big Pause, impact preview | Pause/Resume | Impacted agents | tx failure retry | Fresh-auth step |
| 19 | Dispute resolution | Resolve conflict | Agreement, evidence, responses | Raise/Respond | Timeline | (roadmap) | Evidence hashes |
| 20 | Transaction history | Overview | Filterable table | Open replay | All txs, statuses | pagination | Export (roadmap) |

**Round 1 UI minimum:** screens 5, 8/9 (merged), 11, 12/15 (merged), 16. Everything else is a mock or omitted.

---

## 11. Round 1 prototype and Round 2 plan

### 11.1 Scope matrix

| Feature | Status | Notes |
|---|---|---|
| Agent registration (ERC-8004 link or simple registry) | MUST BUILD | If 8004 integration costs >2h, use a minimal on-chain `AgentRegistry` and say so |
| Mission Capsule + EIP-712 signing | MUST BUILD | F1 |
| Controlled delegation | MUST BUILD | `delegate()` with attenuation |
| Guardian (≥10 rules, 3 outcomes) | MUST BUILD | F2 |
| Scope drift (deterministic + LLM advisory) | MUST BUILD | F3 |
| Escrow create/submit/complete/reject | MUST BUILD | F7 |
| Blocked out-of-scope demo (on-chain revert shown) | MUST BUILD | The money shot |
| Black Box (hash chain + anchors + replay) | MUST BUILD (thin) | F6 |
| Lineage graph | MUST BUILD (tree) | F4 |
| Lazy cascading revocation | MUST BUILD | F5 |
| Time Machine | SHOULD BUILD | Dry-run of Guardian |
| Kill switch | SHOULD BUILD | one function + button |
| Immune System | SIMULATE | counters from demo |
| Contextual reputation | SIMULATE | seeded, labelled |
| Negotiation Court | ROADMAP | slide |
| W3C VC export, ERC-8183 official compat, multi-chain | ROADMAP | slide |

**Be honest on stage:** label simulated items "SIMULATED" in the UI. Judges punish bluffing far more than scope limits.

### 11.2 Round 1 vs Round 2

- **Round 1 (deck + bonus prototype):** submit the PPT; attach a **thin proof**: deployed contracts + Foundry test log showing the over-budget child revert + a 2–3 minute screen recording or hosted demo. A scripted CLI demo is acceptable if UI time is short.
- **Round 2 (30 hours, offline):** build the full vertical slice in 11.6 with the UI, agents and live demo.

### 11.3 Demo script (≈4 minutes). Failed and successful paths are equally important.

| Time | Screen | Presenter clicks | Presenter says |
|---|---|---|---|
| 0:00 | Landing | — | "The payment succeeded. The agent was never authorized. Who do you blame?" |
| 0:20 | Create Mission | Fill budget 5,000, category Data Processing, expiry 48 h → *Sign* → MetaMask confirm | "Acme signs a Mission Capsule: what Agent A may do, nothing more. Only a hash goes on-chain; the task text stays private." |
| 0:50 | Lineage | Click *Delegate to Agent B* (1,500, CleanCo only) | "A can hire B, but B can only get a slice of A's authority. B can't re-delegate." |
| 1:10 | Proposal → Guardian | Run *B attempts StreamFlix 1,500* | "B is prompt-injected by a vendor page. Watch." → **BLOCK** card |
| 1:40 | Guardian detail | Expand checks; point to "AI advisory" label | "Category fails, vendor fails. The AI only *advises*; the rules decide." |
| 1:55 | Foundry/BaseScan | Show reverted tx or test | "Even if our backend were bypassed, the contract reverts." |
| 2:10 | Black Box | Open replay | "Every step is hash-chained and anchored; click verify." |
| 2:25 | Lineage | Click *Revoke* on Agent A's delegation to B → wallet confirm | "Owner revokes. B and everything below it lose authority at once." |
| 2:40 | Proposal | B retries → blocked `ANCESTOR_REVOKED` | "No new unauthorized payment." |
| 2:50 | Happy path | New proposal: Agent A → CleanCo 1,400 → APPROVE → *Time Machine* preview → wallet confirm → escrow funded | "Legitimate work is not blocked." |
| 3:20 | Evidence | Provider submits file; evaluator checklist ✓ | "Payment follows evidence, not claims. The hash proves the file wasn't swapped; the checks judge quality." |
| 3:40 | Settlement | *Release* → wallet confirm → BaseScan link | "Every fund move needed a human confirmation." |
| 3:55 | Lineage + Black Box | Final view | "Verify the agent. Verify the authority. Verify the work. Authorize the payment." |

Use only labelled testnet DemoUSD. Prepare a **backup recording** and pre-funded wallets; pre-load the demo state; never rely on live LLM latency (cache the classifier result for the scripted prompt, but keep a "run live" button).

### 11.4 Round 1 prototype workflow

```mermaid
flowchart LR
    A["Deploy contracts + DemoUSD"] --> B["Register agents A, B"]
    B --> C["Owner signs Mission Capsule"]
    C --> D["A delegates restricted capsule to B"]
    D --> E{"B proposes spend"}
    E -- "StreamFlix 1500" --> F["Guardian BLOCK + on-chain revert"]
    F --> G["Black Box event + lineage red node"]
    G --> H["Owner revokes"]
    H --> I["B retry blocked ANCESTOR_REVOKED"]
    E -- "CleanCo 1400" --> J["Guardian APPROVE + Time Machine"]
    J --> K["Owner confirms: escrow funded"]
    K --> L["Deliverable + evidence hash"]
    L --> M["Evaluator checklist"]
    M --> N["Owner confirms release"]
    N --> O["Settled + BaseScan + Black Box"]
```

### 11.5 Development milestones and dependencies

| Phase | Output | Depends on | Integration risk |
|---|---|---|---|
| M0 Interface freeze | Capsule JSON schema, EIP-712 types, Solidity interfaces, API OpenAPI stub | — | Mismatched field names/units: freeze first |
| M1 Contracts | `MissionRegistry`, `Escrow`, `ServiceRegistry`, `DemoUSD`, Foundry tests | M0 | Signature encoding mismatches with viem |
| M2 Backend + Guardian | Rules, attestation signer, DB, indexer | M0, M1 ABI | Chain-read latency |
| M3 Agents | LangGraph procurement agent + sub-agent + classifier + evaluator | M2 API | LLM flakiness: cache/fallbacks |
| M4 Frontend | Create, proposal/Guardian, lineage, escrow, replay | M2 API, ABIs | Wallet UX edge cases |
| M5 Integration | End-to-end happy and attack paths | M1–M4 | Late discovery of bugs: integrate by hour 8 |
| M6 Deploy + demo prep | Deployed contracts, hosted app, recording | M5 | RPC rate limits; faucet funds |

### 11.6 30-hour Round 2 execution plan (team of 4 assumed `[A]`)

| Hours | Contracts/Chain (P1) | Backend/Guardian (P2) | Agents/AI (P3) | Frontend/UX (P4) | Gate |
|---|---|---|---|---|---|
| 0–2 | Freeze interfaces; scaffold Foundry | Scaffold API + DB; OpenAPI | Agent skeletons; prompts | Design tokens; routes | Interfaces signed off |
| 2–8 | `MissionRegistry`, `DemoUSD`, tests (budget, depth, revoke) | Capsule service; Guardian rules; signer | Procurement + sub-agent flow | Wallet connect; Create Mission screen | **H8: deployed to Base Sepolia, create+delegate works e2e** |
| 8–14 | `Escrow`, `ServiceRegistry`, fuzz/invariants | Evidence endpoints; Black Box hash chain; indexer | Scope classifier; evaluator agent | Proposal/Guardian card; lineage graph | **H14: block path works e2e** |
| 14–20 | Anchoring; pause/resume; gas checks | Time Machine endpoint; revoke impact calc | Attack scenario script; caching | Escrow + evidence + replay screens | **H20: happy path works e2e** |
| 20–25 | Audit pass; fix; verify on BaseScan | Hardening; error handling; seed data | Red-team prompts; fallbacks | Polish; states; kill switch | Feature freeze H25 |
| 25–28 | Final deploy; addresses config | Smoke tests | Demo agent dry runs | Demo flow rehearsal | Demo recorded |
| 28–30 | Buffer | Buffer | Buffer | Buffer/slides | Submit/present |

If behind schedule, cut in this order: Immune System UI → Time Machine → kill switch → reputation → graph polish. **Never cut:** budget/category/revocation enforcement, human confirmation, Black Box replay, the blocked-attempt demo.

---

## 12. Business model

> All prices, fees, volumes and margins in this section are **`[H]` hypotheses** for discussion, not market prices or forecasts. They must be tested with real customers.

### 12.1 Who pays and why

| Segment | Pain | Why they would pay | Priority |
|---|---|---|---|
| AI automation agencies / agent startups | Clients' money, no procurement controls | Faster than building authorization in-house; client-facing audit reports | **First** |
| Agent platform/framework developers | Need payments + permissions primitives | SDK saves months | Second |
| Agent marketplaces | Need to verify buyer authority and settle jobs | Reduces disputes, enables trust | Second |
| Enterprises with multi-agent workflows | Governance, audit | Policy + compliance reporting | Later (long cycles) |
| Payment/escrow platforms | Agent-readiness | Licensable policy engine | Later |
| Agent-as-a-service providers | Getting paid reliably by agents | Verifiable buyer authority | Later |

### 12.2 Revenue streams

| Stream | Target | Value | Pricing mechanism `[H]` | Cost drivers | Adoption barrier | Alternatives |
|---|---|---|---|---|---|---|
| **Transaction fee** | Any org settling jobs | Protected settlement + audit | 0.3–0.5% of settled value with a minimum (e.g., $0.05) and maximum cap; paid by buyer (or split) | Gas, infra | Fee sensitivity on large values; micro-tx overhead | Plain escrow (cheaper, fewer controls) |
| **SaaS subscription** | Teams/orgs | Mission management, policies, audit, team access | Free dev tier; Team ~$99/mo; Business ~$499/mo; Enterprise custom | Hosting, LLM calls, support | Need to prove ROI | Building in-house |
| **API/SDK usage** | Developers | Embed Guardian/Capsules | Free tier (e.g., 1k evaluations/mo); then per 1k evaluations | Compute, RPC | Lock-in fear → open-source SDK | Hand-rolled checks |
| **Enterprise licensing** | Regulated/large orgs | Private deployment, custom policy engine, SSO, support | Annual license | Support, engineering | Procurement time | Internal platform teams |
| **Premium audit/compliance** | Orgs needing evidence | Exports, reports, retention, advanced monitoring | Add-on per seat/org | Storage, report generation | Compliance standards still emerging | Generic SIEM/logging |

Small-transaction handling: percentage fees punish tiny payments, so use minimum fee + free tier; subscription covers small-ticket customers.

### 12.3 Why pay instead of building

- Avoids re-implementing signed mandates, delegation math, revocation, replay protection and audit chains (security-sensitive and easy to get wrong).
- Standardized capsule format across agents and vendors.
- Third-party-verifiable authority that a provider can check without trusting your database.
- Audit exports for clients/auditors.
- Reusable integrations (SDK, framework adapters).
- **Not promised:** elimination of loss or guaranteed security. ProofPay bounds and documents risk; it does not remove it.

### 12.4 Illustrative unit economics `[H]`

| Assumption | Conservative | Moderate | Optimistic |
|---|---|---|---|
| Active organizations | 10 | 50 | 200 |
| Settled txs / org / month | 300 | 1,000 | 3,000 |
| Avg tx value | $40 | $60 | $100 |
| Platform fee | 0.5% | 0.5% | 0.4% |
| Fee / tx | $0.20 | $0.30 | $0.40 |
| Avg subscription / org / month | $99 | $249 | $499 |
| **Revenue / org / month** | $60 + $99 = **$159** | $300 + $249 = **$549** | $1,200 + $499 = **$1,699** |
| **Monthly revenue** | **$1,590** | **$27,450** | **$339,800** |
| Fixed infra (hosting, DB, RPC, LLM) | $400 | $2,500 | $15,000 |
| Gas (assume $0.01/tx, L2 `[A]`) | 3,000 tx → $30 | 50,000 tx → $500 | 600,000 tx → $6,000 |
| Support/maintenance | $0 (founder time) | $3,000 | $30,000 |
| **Total cost** | $430 | $6,000 | $51,000 |
| **Gross margin** | (1,590−430)/1,590 ≈ **73%** | (27,450−6,000)/27,450 ≈ **78%** | (339,800−51,000)/339,800 ≈ **85%** |

Notes: gas of ~$0.01/tx is an assumption informed by Coinbase's May 2025 x402 post stating L2 fees had dropped to around a cent `[V, with limitation: marketing statement, varies by chain/time]`. Founder labor, sales/marketing, legal and audit costs are **excluded**; production smart-contract audits can cost far more than infra and must be budgeted separately. These are not revenue forecasts.

```mermaid
flowchart LR
    C1["AI agencies and startups"] --> P["ProofPay platform"]
    C2["Marketplaces and platforms"] --> P
    C3["Enterprises"] --> P
    P --> R1["Transaction fee on settled jobs"]
    P --> R2["SaaS tiers: policy, audit, team"]
    P --> R3["API and SDK usage"]
    P --> R4["Enterprise license"]
    P --> R5["Premium audit and compliance"]
    R1 --> K["Costs: gas, infra, LLM, support"]
    R2 --> K
    R3 --> K
```

---

## 13. Go-to-market

### 13.1 First market `[D]`
**AI automation agencies and agent-startup teams** (2–10 people). Why: acute client-money risk, fast adoption, developer-led buying, active on X/GitHub/Discord, and they run exactly the multi-agent delegation that creates our problem. Enterprises come later via these teams' clients and via pilots.
Evaluated and deprioritized: marketplaces (few, slow, need critical mass), enterprises (long cycles), web3 infra devs (good for credibility, weak for revenue).

### 13.2 Developer-first strategy
Open-source the Mission Capsule schema + SDK + Foundry contracts (testnet), docs, a 5-minute quickstart ("add a mandate to your LangGraph agent"), example repos (procurement agent, marketplace buyer), hackathon starter templates, and public technical write-ups of the threat model. Keep hosted Guardian, dashboards, audit exports and policy packs as the paid layer.

### 13.3 Content and community
| Channel | Content themes |
|---|---|
| X/Twitter | 30-second blocked-attempt clips; "authorization ≠ payment" threads; OWASP ASI03 explainers |
| LinkedIn | CISO/engineering-lead framing: "agent governance gap" with the SailPoint numbers and limitations |
| GitHub | SDK, examples, issues labelled `good first issue` |
| Dev/Web3/AI-agent communities | Show-and-tell demos in LangChain/LangGraph, Ethereum Magicians (ERC-8004/8183 threads), Base builders |
| Blog | "Why a payment receipt is not proof of authority", threat-model walkthroughs |
| Hackathons | Sponsor/mentor tracks; ship integration bounties |

Sample launch message: *"Your agent can spend. Can you prove it was allowed to? ProofPay signs the mandate, checks every payment, and keeps the receipts."*

### 13.4 Partnership categories (none exist today; do not imply otherwise)
Agent frameworks (LangGraph-style), L2 networks (Base), wallet providers, agent marketplaces, developer tooling, AI-security vendors, standards communities (ERC-8004/8183 authors).

### 13.5 Messaging
- **Tagline:** *Authority for autonomous agents.*
- **Elevator:** ProofPay lets you give an AI agent a task-specific, expiring spending mandate, enforces it on every payment and delegation, releases money only against evidence, and records a verifiable history.
- **Website hero:** *Don't just pay agents. Prove they were allowed to.*
- **Subheading:** Signed mandates, enforced delegation, evidence-based payouts, replayable audit trails.
- **Developer pitch:** Drop-in mandate + policy checks for any agent framework; open schema; testnet in minutes.
- **Enterprise pitch:** Govern agent spending with least privilege, instant revocation and audit-ready evidence.
- **Investor pitch:** The authorization and settlement layer for agent commerce; developer-led distribution, SaaS plus settlement revenue.
- **Social launch post:** *"An AI agent hired another agent that bought something its owner never approved. The payment went through. We built ProofPay so authority is checked before the payment, not argued about after."*

---

## 14. Market size

**Honest status:** I did **not** retrieve a reliable third-party market-size figure for "autonomous agent payments"; none should be quoted until verified. The category is early, and analyst figures for adjacent markets (AI governance, identity, payments) are broad and not interchangeable with our serviceable market. Below is a transparent **bottom-up proxy** built from labelled assumptions.

| Layer | Definition | Method `[A]` |
|---|---|---|
| **TAM** (theoretical) | Organizations running agents that spend money or buy services | N_orgs_total × annual contract value (ACV) |
| **SAM** (serviceable) | Small/mid teams running multi-agent workflows with paid third-party services and willing to adopt developer tooling | N_sam × ACV |
| **SOM** (obtainable early) | Orgs reachable via our first-market channels in ~12 months | N_som × ACV |

Illustrative numbers (replace with researched data): suppose `N_sam = 5,000` teams `[A]`, `ACV = $2,400/yr` ($200/mo blended) `[H]` → SAM ≈ **$12M/yr**. Suppose we reach `N_som = 40` paying teams `[A]` → SOM ≈ **$96K/yr**. Treat this as a *sizing method*, not a market claim. **Action before the deck:** find (a) counts of production agent deployments from reputable surveys (disclose sample/methodology), (b) comparable pricing of agent-security/identity tools, then recompute.

---

## 15. Competitive advantage and defensibility

| Type | Examples | Copy difficulty |
|---|---|---|
| Easily copied | Single features (Time Machine, dashboards), UI | Low |
| Meaningful engineering | Correct attenuation/budget accounting, lazy cascade, hash-chained audit with anchors, Guardian rule engine, evaluator pipeline | Medium |
| Ecosystem advantages (grow with adoption) | Open capsule schema becoming a de facto format; SDK adapters for frameworks; integrations with ERC-8004/AP2/x402 | Medium-high if adopted |
| Potential network effects | Providers that accept ProofPay mandates attract buyer agents and vice-versa; shared revocation signal; contextual reputation data | Needs scale; not guaranteed |
| Data advantages | Audit and delegation history, policy templates from real usage | Accumulates slowly |

No single feature is a moat. Defensibility `[D]`: (1) win developers with an open standard-aligned schema; (2) become the integration point between identity (8004), authority (mandates), payments (x402/escrow); (3) accumulate policy packs and audit tooling that enterprises depend on; (4) build the provider-side acceptance network.

---

## 16. Roadmap (stage-gated, no calendar promises)

```mermaid
flowchart LR
    S1["Stage 1: Hackathon prototype"] --> S2["Stage 2: Developer beta"]
    S2 --> S3["Stage 3: Customer pilots"]
    S3 --> S4["Stage 4: Production infrastructure"]
    S4 --> S5["Stage 5: Ecosystem expansion"]
```

| Stage | Features | Technical needs | Customer goal | Success metrics | Major risks | Exit criteria |
|---|---|---|---|---|---|---|
| 1 Hackathon | Vertical slice (11.1) on testnet | Foundry, FastAPI, React, LangGraph | Judges understand and believe it | Shortlist; working demo; tests green | Scope creep | Round 2 qualification or post-event decision |
| 2 Dev beta | SDK, docs, quickstart, better audit tooling, 8004 integration | Packaging, CI, docs site | 10–20 developers integrate | Integrations; quickstart <15 min; feedback | Little demand | Developers repeatedly use it |
| 3 Pilots | Org policies, team access, monitoring, reports | Auth/RBAC, hosted Guardian | 3–5 pilot teams | Pilot retention; incidents blocked in real use | Integration friction | Pilots pay or commit |
| 4 Production | Audits, key management (KMS/HSM), scalability, dispute flows, multi-guardian | Security audit, SRE, mainnet L2 | Pay for reliability | SLOs, audit pass | Smart-contract risk, cost | Audited contracts live |
| 5 Ecosystem | Cross-platform identity, AP2/x402/ERC-8183 interop, more chains | Standards work | Partner integrations | Partner count, volume | Standards churn | Sustainable growth |

---

## 17. Team structure and execution

| Role | Owns | Hands off |
|---|---|---|
| **P1 Contracts & chain** | Solidity, Foundry tests, deploy scripts, ABIs, anchoring, viem helpers | ABIs + addresses + typed-data definitions |
| **P2 Backend & policy engine** | FastAPI/Express, Postgres, Guardian rules, attestation signing, indexer, Black Box | OpenAPI + DB migrations |
| **P3 Agents & AI** | LangGraph agents, scope classifier, evaluator, attack/happy scripts | Agent runner + test prompts |
| **P4 Frontend & UX** | React app, wallet flows, lineage graph, replay, demo polish, slides | UI + demo script |

(If only 2–3 people: merge P2+P3 and P1 takes ABIs + part of backend; cut SHOULD items.)

**Shared contracts:** `/spec/capsule.schema.json`, `/spec/eip712-types.ts`, `/contracts/interfaces/*.sol`, `/spec/openapi.yaml`. Freeze at hour 2; change only by PR with all owners tagged.
**Git:** trunk-based with short-lived branches `feat/<area>-<topic>`; PRs need one review; `main` always deployable to staging; tags `demo-v1`.
**Integration checkpoints:** H8 (create+delegate), H14 (block path), H20 (happy path), H25 freeze.
**Testing ownership:** P1 contract tests + invariants; P2 rule-engine unit tests; P3 agent scenario tests; P4 e2e (Playwright) smoke.
**Risk management:** daily "red/amber/green" per feature; cut list pre-agreed (11.6); secrets only in `.env` (gitignored), a pre-commit secret scanner; never commit keys.

---

## 18. Testing and success metrics

| # | Scenario | Expected result |
|---|---|---|
| T1 | Valid authorized transaction | Guardian APPROVE → owner confirm → escrow funded → settles |
| T2 | Out-of-budget | BLOCK `BUDGET_EXCEEDED`; contract revert `BUDGET` if forced |
| T3 | Out-of-scope category | BLOCK `CATEGORY_NOT_ALLOWED`; revert `CATEGORY` |
| T4 | Unauthorized child delegation (budget > cap, widened scope, depth exceeded, re-delegation) | `delegate()` reverts with specific error |
| T5 | Expired mandate | BLOCK `EXPIRED`; revert `INACTIVE` |
| T6 | Revoked parent | Child inactive immediately |
| T7 | Child transacts after revocation (old attestation) | Revert `INACTIVE` |
| T8 | Missing evidence | `complete` not recommended; owner cannot release without override logged |
| T9 | Failed evaluation | Recommendation REJECT; `reject` refunds buyer |
| T10 | Partial delivery | Flagged "partial"; R1: reject/refund or owner decision logged; split = roadmap |
| T11 | Duplicate request (same nonce) | Second rejected `REPLAY` |
| T12 | Unauthorized escrow release (non-evaluator) | Revert role check |
| T13 | Human approval required | No fund moves without owner wallet tx |
| T14 | Blockchain tx failure (revert/out of gas) | State machine remains consistent; retry with new nonce; Black Box logs failure |
| T15 | Timeout | `claimRefund` after expiry returns funds |
| T16 | Reentrancy attempt (malicious token mock) | Reverts under `nonReentrant` |
| T17 | Invariants (fuzz) | `spent + allocated ≤ budget`; `Σ child budgets ≤ parent budget`; escrow balance = Σ funded unsettled |

**Prototype success criteria (measure, don't assume):** valid transaction settles; out-of-scope rejected; child cannot exceed inherited permissions; revocation prevents later actions; Black Box reconstructs lifecycle with hash verification; evidence reference verifiable; a non-technical tester can explain why an action was approved/reviewed/blocked (run 3 informal user tests). **Do not state performance or security benchmarks until measured.**

---

## 19. Presenting to win

### 19.1 Deck structure mapped to the real template

The organizers' template has a cover, **four content slides**, a team slide and a removable contact slide. Keep to it. Your 16 story beats are folded into these:

| Template slide | Story beats folded in | Core message | Exact content | Visual | Presenter says | Judges should remember |
|---|---|---|---|---|---|---|
| **Cover** | Hook | ProofPay: authority for autonomous agent payments | Idea title; Team (registered); Domain: AI × Web3; Track: Web3, sub-track 02 Autonomous Agent Payments | Logo + one-line tagline | *"The payment succeeded. The agent was never authorized."* | Name + tagline |
| **01 Problem Statement** | Opening hook, problem, why now, real scenario | A payment receipt doesn't prove authority | 3 sentences of problem; the Acme 5,000-token scenario in a 4-step strip (authorize → delegate → drift → blocked); 3 stats with source + limitation chips (SailPoint 82%/44%/80%, OWASP ASI03, Gartner >40% projects canceled due partly to inadequate risk controls); named first user | Scenario strip graphic | Tell the story in 40 s; cite stats as *survey/forecast* | "Authority, not payment, is the gap" |
| **02 Product Idea** | Solution, flagship USPs, workflow, why AI/blockchain/identity are essential | Sign what an agent may do; check every payment; pay on evidence | One-line product; **3 flagship cards**: Mission Capsule · Guardian · Black Box; 6-step user flow; mini "removal test" table (what breaks without chain / identity / AI); supporting features as small chips | Flow diagram (6.3 simplified) + prototype screenshot/QR to demo | Walk the flow once; stress human wallet confirmation on every fund move | 3 USPs |
| **03 How Unique Is It?** | Competitive differentiation | We integrate what exists into one lifecycle | Table: AP2, MetaMask delegation, ERC-8183, ERC-8004, x402 → what each does well → what ProofPay adds (attenuation + lazy revocation + Guardian + Black Box + UX); "we reuse standards, not reinvent" | 9.2 table condensed | *"Pieces exist; the lifecycle doesn't."* Admit prior art up front | Honesty + clear delta |
| **04 Tech Stack** | Architecture, stack, prototype, business, roadmap, 30-hr plan | Feasible, essential, safe | Architecture diagram (7.1 simplified); declarations block (2.4: chain, contracts, tools, identity standards, first user); testnet-only; **30-hour plan strip** (0–8 / 8–14 / 14–20 / 20–30 with gates); what's built now vs roadmap; 1 line of business model | Architecture + timeline | Point to deployed contract links and the Foundry test result | "It already runs on testnet" |
| **Team Members** | Team | Skills cover every layer | Names/emails/phone/year; one-line role each | — | — | Coverage |

If organizers permit an extra slide, split Slide 04 into "Architecture + declarations" and "30-hour build plan + roadmap + business". **Ask; don't assume.** Put the business model and market in a single compact band on Slide 04 or in speaker notes; the rubric does not score them explicitly.

### 19.2 Opening story

> "Imagine you give an AI agent permission to buy a data-cleaning service for 5,000 tokens. It hires a second agent to help. That second agent reads a vendor page, gets tricked, and tries to buy something you never approved. The payment would have succeeded. The wallet had funds. The signature was valid. So: who authorized it? Who controlled the second agent? And if it had bought the right service — how would you prove the work was actually done? **That gap — between *a payment happened* and *someone was authorized to make it* — is what ProofPay closes.**"

### 19.3 Three flagship differentiators (and why not twelve)

1. **Mission Capsule** — task-specific, signed, attenuating authority.
2. **ProofPay Guardian** — checks every action against the whole chain *before* money moves (contract re-enforces).
3. **Agent Black Box** — hash-chained, anchored, replayable history.

Supporting: Evidence-to-Payout, Cascading Revocation, Lineage Graph, Time Machine, Reputation, Kill Switch, Immune System, Negotiation Court. **Why lead with three:** the rubric rewards simplicity for Web3 newcomers and a feasible 30-hour plan; judges retain three ideas; twelve invites "shallow everywhere"; and each flagship maps to a rubric line (authority → safety; Guardian → essential tech + safety; Black Box → verifiability/data ownership).

### 19.4 Judge Q&A (answer honestly; never bluff)

1. **Why blockchain?** Three parties who don't trust each other's databases need shared truth for: mandate validity/revocation, escrow custody, and tamper-evident anchors. A provider can check authority without trusting the buyer's platform.
2. **Why isn't a normal escrow contract enough?** Escrow answers "who holds the money and who releases it." It doesn't answer "was the buyer agent authorized, within scope and budget, through a valid delegation chain?" We add that in front of escrow.
3. **Why not a conventional wallet?** A key gives all-or-nothing power. A mandate gives task-specific, expiring, attenuating limits enforced by contract, plus human confirmation.
4. **How do you verify an AI agent's identity?** Agents register an identity (ERC-8004 identity NFT, or a minimal registry in the prototype) bound to a wallet; the agent proves control by signing a challenge. This proves *key control*, not real-world identity.
5. **What exactly is signed?** Owner signs the capsule (EIP-712 typed data with limits + capsule hash). Agent signs each intent. Parent agent signs delegations. Guardian signs attestations. Each has a domain, nonce and deadline.
6. **Can an agent forge a Mission Capsule?** No: capsule creation requires the owner's signature; the contract verifies it and stores the hash. A different capsule yields a different hash.
7. **How do you restrict child-agent permissions?** `delegate()` enforces: budget ≤ cap and ≤ parent's unallocated budget, expiry ≤ parent, category ⊆ parent, depth ≤ max, no re-delegation unless allowed — and the parent agent signs it.
8. **What happens when a parent is revoked?** `isActive` walks ancestors on every action, so descendants become inactive instantly with O(depth) cost, no iteration over children.
9. **What if an agent is compromised?** Its damage is capped by its remaining mission budget, scope and expiry; every fund move needs owner confirmation; we can pause or revoke. We can't undo already-settled transfers.
10. **What if the policy engine (Guardian) fails?** It fails closed (REVIEW/BLOCK). Hard limits are re-enforced in contracts, so a bypassed Guardian can't exceed budget, scope, expiry or revocation. Soft rules (semantic ambiguity, anomalies) would be missed — a documented trust assumption.
11. **Can AI approve its own payment?** No. AI may push a decision toward REVIEW/BLOCK, never toward APPROVE against a deterministic rule, and the owner's wallet must confirm.
12. **How do you evaluate subjective deliverables?** Deterministic checks first; an evaluator agent for qualitative criteria as an *advisory*; human review for release; disputes escalate to a designated arbitrator (roadmap).
13. **What if the evaluator is manipulated?** Sandbox/parse deliverables, schema-validate evaluator output, keep human confirmation, track dispute rates; multi-evaluator quorum is roadmap.
14. **What data is on-chain?** Capsule hash, numeric limits, category bitmap, status, parent links, escrow state, event hashes. 
15. **What data is private?** Task text, acceptance criteria text, deliverables, Guardian reasoning, prompts — off-chain in our DB/storage.
16. **How expensive is it?** Unmeasured in R1. We'll measure gas per function on Base Sepolia/Foundry gas reports; L2 fees are expected to be low, but we won't quote numbers before testing.
17. **How does it scale?** Bounded-depth checks avoid per-child loops; batching of anchors and L2 deployment are the levers. We haven't load-tested.
18. **Who is your competitor?** AP2 + MetaMask delegation (authority), ERC-8183 (escrow/evaluator), ERC-8004 (identity/reputation), x402 (payments). We integrate and add enforcement + UX; see 9.2.
19. **How is this different from ERC-8004?** 8004 gives identity, reputation, validation registries and explicitly leaves payments out `[V]`. We *use* its identity and add authority, delegation limits, payments and audit.
20. **How is this different from ERC-8183?** 8183 is job escrow with an evaluator `[V]`. It doesn't define who authorized the client agent, delegation limits, or pre-execution policy. Our escrow is 8183-shaped; we add the authority layer.
21. **What is actually implemented?** Exactly the MUST BUILD list at submission time; simulated items are labelled. Point to deployed addresses and tests.
22. **What can be completed in 30 hours?** The vertical slice in 11.1/11.6; Immune System, reputation and disputes are simulated or roadmap.
23. **Who will pay?** Agent agencies/startups first (SaaS + per-settlement fee), later platforms/enterprises. All pricing is hypothesis.
24. **How will you acquire users?** Open-source SDK + schema, demos, hackathons, communities (13).
25. **Biggest technical limitation?** Off-chain trust: Guardian, classifier and Black Box completeness depend on our backend; and finalized transfers can't be reversed. Mitigation: on-chain hard limits, anchors, human confirmation, and a roadmap toward multi-guardian and third-party witnesses.
26. **Isn't the human confirmation defeating "autonomous"?** The agent does discovery, comparison, delegation, preparation and evaluation; the human confirms fund movement per the event's safety rule. Capsule thresholds let owners raise autonomy for small amounts in production.
27. **Why Base Sepolia?** EVM, free faucets, low fees, ecosystem alignment with ERC-8004/x402 tooling; chain is swappable.
28. **Isn't MetaMask delegation already this?** It's strong prior art for on-chain delegation/caveats `[V]`; we built a purpose-specific, simpler model with budget accounting, lazy cascade and Guardian/Black Box around it, and could integrate it later.

---

## 20. Diagram index

| # | Diagram | Section |
|---|---|---|
| 1 | High-level architecture | 7.1 |
| 2 | On-chain vs off-chain | 7.3 |
| 3 | Complete transaction sequence | 6.3 |
| 4 | Mission Capsule lifecycle | F1 |
| 5 | Delegation and revocation flow | F5 |
| 6 | Guardian decision flow | F2 |
| 7 | Evidence-to-Payout sequence | F7 |
| 8 | Lineage graph | F4 |
| 9 | Database ER diagram | 7.6 |
| 10 | Round 1 prototype workflow | 11.4 |
| 11 | Business model | 12.4 |
| 12 | Roadmap | 16 |
| + | Security layers | 8.3 |

Artifacts included: Mission Capsule JSON (F1), delegation attenuation rules (F1), Guardian decision JSON (F2), audit record (F6), escrow lifecycle (F7), API example (7.7), contract pseudocode (7.4), threat model (8.2), feature matrix (5), comparison matrices (9), revenue assumptions (12.4).
*(Mermaid syntax was written carefully but not rendered in this environment; paste each block into mermaid.live to confirm before relying on it.)*

**Sample delegation record (off-chain, signed by parent agent):**
```json
{
  "schema": "proofpay.delegation/v1",
  "parentMissionId": 10, "childMissionId": 11,
  "parentAgent": "0xAGENT_A", "childAgent": "0xAGENT_B",
  "grant": { "budget": "1500", "allowedVendors": ["0xCLEANCO"], "categories": ["DATA_PROCESSING"],
             "expiresAt": 1764300000, "mayRedelegate": false },
  "capsuleHashParent": "0x7f2...", "nonce": 5, "issuedAt": 1764152000,
  "signature": { "type": "eip712", "signer": "0xAGENT_A", "value": "0x..." }
}
```

---

## 21. Reference library and evidence ledger

### 21.1 Verified external facts (retrieved during this session)

| Claim / topic | Source | Publication date | Key finding (paraphrased) | How we use it | URL |
|---|---|---|---|---|---|
| Agent adoption vs governance | SailPoint, "AI agents: The new attack surface" (survey by Dimensional Research; n=353 IT professionals with enterprise security responsibilities, 5 continents) | 28 May 2025 | 82% of orgs use AI agents; only 44% have policies to secure them; 80% say agents took unintended actions; 39% accessed unauthorized systems; 23% reported agents tricked into revealing credentials; 98% plan to expand use | Problem slide; frame as *perceptions/self-reported*, vendor-sponsored | https://www.sailpoint.com/press-releases/sailpoint-ai-agent-adoption-report · https://www.businesswire.com/news/home/20250528829358/en |
| Agents ordering things unintentionally | CFO Dive coverage of same SailPoint survey | mid-2025 | Reports 16% said agents inappropriately ordered something | Optional supporting number; same limitations | https://cfodive.com/news/ai-agents-coaxed-revealing-access-credentials-sailpoint-cybersecurity/749622 |
| Agentic security risks | OWASP GenAI Security Project, Top 10 for Agentic Applications 2026 (announcement coverage; >100 contributors) | Dec 2025 (secondary coverage dated 10 Dec 2025) | Lists ASI01 Agent Goal Hijack, ASI02 Tool Misuse & Exploitation, ASI03 Identity & Privilege Abuse among top risks; recommends least privilege, validating high-impact actions, auditability | Problem + threat model | https://genai.owasp.org (primary not fetched this session; secondary: https://www.paloaltonetworks.com/blog/?p=349925, https://www.microsoft.com/en-us/security/blog/?p=146120) |
| Project failure forecast | Gartner press release | 25 Jun 2025 | Predicts >40% of agentic AI projects canceled by end of 2027 due to costs, unclear value or inadequate risk controls; "agent washing"; ~130 real vendors of thousands | "Why now / risk controls" (prediction, not measurement) | https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027 |
| Adoption forecast | Gartner via RCR Wireless | 27 Jun 2025 | 33% of enterprise software to embed agentic AI by 2028; ≥15% of daily work decisions autonomous by 2028 | Optional; secondary source | https://www.rcrwireless.com/20250627/business/agentic-ai |
| ERC-8004 | Ethereum Improvement Proposals | Created 2025-08-13 (Draft) | Identity, Reputation, Validation registries; authors from MetaMask, Ethereum Foundation and others | Identity layer | https://eips.ethereum.org/EIPS/eip-8004 |
| ERC-8004 implementation status | erc-8004 contracts repo; Alchemy overview | 2026 | Identity (ERC-721) & Reputation registries deployed; payments out of scope; Validation Registry reworked and not in official mainnet set | Design scoping; don't depend on validation | https://github.com/erc-8004/erc-8004-contracts · https://www.alchemy.com/overviews/erc-8004.md |
| ERC-8183 | Ethereum Improvement Proposals | Created 2026-02-25 (Draft) | Job escrow: client funds, provider submits, evaluator completes/rejects; expiry refund; hooks | Escrow shape | https://eips.ethereum.org/EIPS/eip-8183 |
| ERC-8183 deployment status | docs.rs `erc8183` crate docs | 2026 | States "no official deployment yet" | Don't assume canonical contract | https://docs.rs/erc8183 |
| ERC-8183 limits | CryptoSlate analysis | 2026 | Does not by itself solve evaluator trust, disputes or identity | Honest positioning | https://cryptoslate.com/?p=523522 |
| AP2 mandates | Google Cloud blog | 16 Sep 2025 | Mandates = signed, VC-based proof of user instructions; Intent, Cart, Payment mandates; human-present and delegated flows; audit trail | Closest conceptual prior art | https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol · https://techcrunch.com/2025/09/16/google-launches-new-protocol-for-agent-driven-purchases |
| Delegation with caveats / redelegation | MetaMask Delegation Toolkit docs | 2025–26 | Delegations with caveat enforcers; redelegation can apply additional restrictions; compatible with ERC-7710/7715 (experimental) | Prior art; possible integration | https://docs.metamask.io/delegation-toolkit/concepts/delegation · https://docs.metamask.io/delegation-toolkit/concepts/caveat-enforcers |
| x402 | Coinbase Developer Platform | 6 May 2025 | HTTP 402-based stablecoin payments for APIs/agents; notes L2 fees around 1 cent | Payment-rail context; gas assumption (marketing claim) | https://www.coinbase.com/developer-platform/discover/launches/x402 · https://docs.stripe.com/payments/machine/x402 |
| ERC-8004 empirical study | arXiv preprint (not peer-reviewed; not read in full) | 2026 | Studies the deployed ERC-8004 ecosystem | Optional further reading | https://arxiv.org/pdf/2606.26028 |
| AP2 attack research | arXiv preprint (not read in full) | 2026 | Discusses "whisper attacks" on AP2 and a binding defense | Shows signed mandates alone don't bind the *decision* | https://arxiv.org/pdf/2609.11757 |

### 21.2 Cited but **not fetched** this session (verify before use)
W3C VC Data Model 2.0 (https://www.w3.org/TR/vc-data-model-2.0/), W3C DID Core (https://www.w3.org/TR/did-core/), EIP-712 (https://eips.ethereum.org/EIPS/eip-712), OpenZeppelin docs, LangGraph docs, Base docs, Foundry book. Their roles here are standard-knowledge claims, not researched facts.

### 21.3 Research gaps (do not paper over)
Not researched: Cloud Security Alliance and NIST agent-identity guidance; independent *measured* agent-incident datasets; enterprise adoption surveys beyond SailPoint/Gartner; market-size reports; competitor products such as agent wallets/spend-account providers (e.g., Skyfire is only mentioned in press coverage of AP2). **Do these before final submission if time allows.**

### 21.4 Separation of knowledge types

| Type | Items |
|---|---|
| Verified external facts | Section 21.1 |
| Our assumptions `[A]` | 6-agent chains rare; depth ≤ 3 sufficient; team of 4; gas ≈ $0.01/tx; SAM counts |
| Design decisions `[D]` | Lazy cascade; merged contracts; Guardian fail-closed; human confirm threshold 0; Base Sepolia |
| Future hypotheses `[H]` | Pricing; adoption; network effects; ERC-7710 integration |

---

## 22. Self-review and final summary pack

### 22.1 Critical review

**A. Technical architect.** *Strengths:* small contract surface; hard rules enforced on-chain; bounded-depth lazy revocation; clear trust assumptions. *Gaps to close:* (1) `Spent` accounting for a child's spend vs the parent's `allocated` needs invariant tests (no double count); (2) the contract needs a non-forgeable category (ServiceRegistry admin is a centralized assumption); (3) EIP-712 type definitions must be frozen early; (4) decide ERC-8004 integration vs minimal registry by hour 4; (5) Guardian attestation key is a single point of failure (testnet acceptable).
**B. Hackathon judge.** *Strengths:* clear problem, honest prior-art handling, visible human confirmation, strong blocked-attempt demo, essential-tech answers. *Risks:* looks like "too many features"; AI role can seem decorative unless the live classifier + agent actions are visible; deck template constrains narrative; prototype may eat deck time. *Mitigation:* lead with 3 USPs; show an agent actually deciding; protect deck time.
**C. Investor.** *Strengths:* identifiable first user, layered revenue, developer-led GTM. *Gaps:* no customer evidence; market sizing is a method not a number; production audit cost; dependence on draft standards and on agent-payment adoption. Treat the business model as hypotheses to test with 10 customer interviews.

### 22.2 One-page executive summary
ProofPay is an authorization and settlement layer for autonomous AI agents that spend money. Owners sign a **Mission Capsule** (task, budget, scope, expiry, delegation rules). Agents can sub-delegate only *narrower* authority. Before any payment, **Guardian** checks the whole chain; the contract re-enforces hard limits; a human confirms every fund move. Funds sit in **escrow** and release against evidence and evaluator checks. Revocation cascades lazily through the delegation tree. The **Agent Black Box** records a hash-chained, on-chain-anchored history replayable by anyone with access. Built on Base Sepolia with Solidity/Foundry, FastAPI/Node, PostgreSQL, React, and LangGraph agents; reuses ERC-8004 identity and an ERC-8183-shaped escrow. First user: small agent agencies/startups. Revenue hypotheses: per-settlement fee + SaaS + API. Round 1 proves a vertical slice: sign → delegate → block out-of-scope → revoke → pay on evidence → replay.

### 22.3 Final recommended problem statement
*"As AI agents begin to buy services and hire other agents with their owners' money, there is no verifiable way to prove that an agent was authorized, stayed in scope, delegated safely and delivered the work. A payment receipt shows that value moved, not that authority existed. ProofPay makes the authority behind every agent transaction enforceable, revocable, evidence-linked and auditable."*

### 22.4 Final product positioning
*An identity-aware, authority-controlled and evidence-based payment infrastructure for autonomous AI agents.* Tagline: **Authority for autonomous agents.** Principle: Verify the agent. Verify the authority. Verify the work. Authorize the payment.

### 22.5 Three flagship USPs
1. Mission Capsule (task-specific attenuating authority) 2. ProofPay Guardian (pre-payment enforcement, contract as last line) 3. Agent Black Box (tamper-evident, replayable audit).

### 22.6 Recommended Round 1 MVP
Contracts (`MissionRegistry`, `ProofPayEscrow`, `ServiceRegistry`, `DemoUSD`) with Foundry tests; Guardian with ≥10 rules + advisory classifier; capsule signing; delegation; blocked attempt; revoke; escrow happy path with human confirms; Black Box replay; lineage tree. Everything else simulated/labelled.

### 22.7 Strongest demo storyline
Sign capsule → delegate to Agent B → B is tricked → **BLOCK** (off-chain reasons + on-chain revert) → owner revokes → retry fails → legitimate purchase flows through escrow with wallet confirms → evidence → release → replay timeline with verified hashes. (Script: 11.3.)

### 22.8 Proposed business model
Free open-source SDK/schema; paid hosted Guardian + dashboards (SaaS tiers); small per-settlement fee with minimum; enterprise licensing and premium audit later. All pricing `[H]`.

### 22.9 Top ten verified references
1. EIP-8004 · 2. EIP-8183 · 3. erc-8004-contracts repo · 4. Google AP2 announcement · 5. MetaMask Delegation Toolkit (delegation/caveats) · 6. SailPoint report/press release · 7. OWASP Top 10 for Agentic Applications (via coverage; fetch primary) · 8. Gartner press release (25 Jun 2025) · 9. Coinbase x402 launch post · 10. Code Relay 5.0 Web3 track guidelines (provided). URLs in 21.1.

### 22.10 Top ten risks and mitigations

| # | Risk | Mitigation |
|---|---|---|
| 1 | Scope creep (12 features) | Lock MUST list; pre-agreed cut order |
| 2 | Looks like "AI + blockchain wrapper" | Removal-test slide; show live agent decisions and on-chain revert |
| 3 | Over-claiming standards/prototype | Status labels; "ERC-8183-shaped"; label simulated |
| 4 | Template/deck mismatch | Use official template; confirm extra-slide policy |
| 5 | Integration failures between modules | Interface freeze H2; e2e gates H8/H14/H20 |
| 6 | LLM flakiness in demo | Cache scripted outputs; live toggle; backup video |
| 7 | Contract bug (budget accounting) | Invariant/fuzz tests; small surface |
| 8 | Draft-standard instability | Reuse minimally; keep adapters thin |
| 9 | Off-chain trust criticism | State assumptions; on-chain hard limits; anchors |
| 10 | Secrets leak / real funds | Gitignored `.env`; secret scanner; testnet only |

### 22.11 Round 1 submission checklist
- [ ] Used the **official PPT template** (cover + 01–04 + Team); removed the "Reach out" slide if instructed
- [ ] Deck covers: problem & who faces it; solution & how it works; why AI/blockchain/identity are essential; architecture; 30-hour build plan
- [ ] Declared: chain & why; smart contracts & tools; first user; identity/credential standards; testnet/synthetic only
- [ ] Every stat has source + limitation; nothing unverified
- [ ] Human confirmation on every fund move is visible in the demo
- [ ] Prototype attached (hosted link/video/repo + contract addresses) — clearly labels simulated parts
- [ ] No keys/seed phrases/API keys in repo or deck
- [ ] No claims of "first", "compliant", or production security
- [ ] Mermaid diagrams rendered and exported as images for slides
- [ ] Agent Card **not** required (Web2 track only) — confirmed
- [ ] Team details filled; file named per Unstop instructions; submitted before deadline (**deadline not provided to me — check Unstop**)

### 22.12 Open items for the team
Team name and members; Round 1 deadline; whether an extra slide is allowed; whether Soulverse's SDK/resources (Drive guide linked in the track PDF) should be used or referenced — the PDF says it holds the SDK, track guidelines and judging details, which I could not open. **Read it before finalizing.**
