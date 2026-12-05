# ProofPay — PRD · TRD · App Flow · Schema

Round 1 hackathon build (Code Relay 5.0, Web3 track). Scope = MUST/SHOULD BUILD items only (see SKILL.md §11.1); everything else is roadmap and intentionally excluded here.

---

## 1. PRD — Product Requirements

### 1.1 Problem
AI agents now buy services and hire other agents with their owner's money. A successful payment proves funds moved — it proves nothing about whether the agent was authorized, stayed in scope, delegated safely, or delivered the work. There is no verifiable way to establish, enforce, and audit the *authority* behind an agent's spend.

### 1.2 Users
| User | Need | Priority |
|---|---|---|
| Owner (small AI agency / agent-startup team, 2–10 people) | Bound and audit what their agents buy with client money | Primary |
| Buyer agent (Agent A) | Act within a signed mandate, delegate narrower sub-mandates | Primary |
| Sub-agent (Agent B) | Operate within inherited, narrower limits | Primary |
| Provider / service vendor | Get paid only once; trust the buyer was actually authorized | Secondary |
| Hackathon judge | Understand the system and see it work in ~4 minutes | Secondary (demo-only) |

### 1.3 Goals (Round 1)
1. Show a human sign a task-specific, expiring, budget/category/vendor-scoped mandate (Mission Capsule).
2. Show that mandate delegated to a sub-agent with authority that can only shrink, never widen.
3. Show an out-of-scope payment attempt get blocked, off-chain and on-chain, before any funds move.
4. Show revocation cascade instantly to all descendants.
5. Show a legitimate payment flow through escrow, gated on delivered evidence, with a human wallet confirmation on every fund-moving step.
6. Show a tamper-evident, replayable record of the whole thing.

### 1.4 Non-goals (Round 1)
- No real money, ever (testnet DemoUSD only).
- No full W3C VC/DID implementation — EIP-712 + a VC-shaped JSON is enough.
- No multi-guardian quorum, no dispute arbitration, no ML-based anomaly detection.
- No claim of standards compliance ("ERC-8004 compliant" is prohibited phrasing — see SKILL.md §0.2).

### 1.5 Features in scope, by build tier
| Feature | Tier | Notes |
|---|---|---|
| Mission Capsule (sign, hash, anchor) | MUST | F1 |
| ProofPay Guardian (≥10 rules, 3 outcomes) | MUST | F2 |
| Scope Drift Detection (deterministic + LLM advisory) | MUST | F3 |
| Delegation Lineage Graph (simple tree) | MUST | F4 |
| Cascading Revocation (lazy ancestor check) | MUST | F5 |
| Agent Black Box (hash chain + anchors + replay) | MUST | F6 |
| Evidence-to-Payout Escrow | MUST | F7 |
| Transaction Time Machine (dry-run preview) | SHOULD | F8 |
| Emergency Kill Switch | SHOULD | F11 |
| Digital Immune System | SIMULATE | F9, counters only |
| Contextual Reputation | SIMULATE | F10, seeded |
| Negotiation Court | ROADMAP | F12, not built |

### 1.6 Success criteria (measured, not assumed)
- A valid in-scope transaction settles end-to-end.
- An out-of-scope attempt is blocked off-chain (Guardian) and would revert on-chain if forced.
- A child mandate cannot exceed its parent's remaining budget, category set, or expiry.
- Revoking a parent makes every descendant inactive on its very next action.
- Every step of one transaction's lifecycle is reconstructable and hash-verifiable in the Black Box.
- 3 informal non-technical testers can correctly explain why a given action was approved/reviewed/blocked.

### 1.7 Constraints
- Testnet only (Base Sepolia). No real keys/seed phrases/API keys committed.
- Human wallet confirmation required on every fund-moving transaction (`humanApprovalAbove = 0` for the demo).
- 30-hour build budget for the full vertical slice (Round 2); Round 1 is deck + thin proof.

---

## 2. TRD — Technical Requirements

### 2.1 Stack
| Layer | Choice |
|---|---|
| Chain | Base Sepolia (testnet) |
| Contracts | Solidity + Foundry, OpenZeppelin primitives |
| Identity | ERC-8004 Identity Registry (reused, not rewritten) — verify exact deployed address before use |
| Backend | FastAPI (or Express) + PostgreSQL |
| Agent orchestration | LangGraph (Python) |
| Signing | viem (frontend), EIP-712 typed data throughout |
| Marketing/landing site | Next.js (App Router) + React 19, Tailwind (custom tokens, no default palette) |
| 3D / motion (landing site) | Three.js via react-three-fiber + drei, GSAP + ScrollTrigger, Lenis smooth scroll, @react-three/postprocessing (bloom only) |
| Dashboard app | React + viem + a graph library (React Flow or D3) for the lineage view |
| Hosting | Vercel (frontend), any Base Sepolia RPC provider for chain reads |

### 2.2 Contracts (kept deliberately small — 3 custom + 1 token + 1 reused registry)

**`MissionRegistry`** — mandates, delegation, revocation, spend authorization.
- State: `missions[id]`, `parentOf`, `revoked`, `suspended`, `spent`, `allocatedToChildren`
- Functions: `createMission`, `delegate`, `revoke`, `suspend`, `resume`, `isActive`, `authorizeSpend`
- Events: `MissionCreated`, `Delegated`, `Revoked`, `Suspended`, `Spent`
- Access: owner-only revoke/suspend; escrow-only `authorizeSpend`; agent-signature-gated `delegate`

**`ProofPayEscrow`** — ERC-8183-shaped job escrow + evidence hashes (state it as "shaped", never "compliant" — see SKILL.md §7.5).
- State: `jobs[id]`, `status ∈ {Open, Funded, Submitted, Completed, Rejected, Expired}`, hashes
- Functions: `createJob`, `setBudget`, `fund`, `submit`, `complete`, `reject`, `claimRefund`
- Events: `JobCreated`, `Funded`, `Submitted`, `Completed`, `Rejected`, `Refunded`
- Guards: `ReentrancyGuard`, `SafeERC20`, role checks (client/provider/evaluator)

**`ServiceRegistry`** — binds providers/services to categories.
- `service[id] = {provider, category, active}`; `register`, `setActive`; admin-curated in prototype.

**`DemoUSD`** — OpenZeppelin ERC-20 test token with a faucet `mint`.

**Authority attenuation rule** (enforced in `delegate()`):
```
child.budget      ≤ parent.budget − Σ(parent's other children's budgets)
child.expiresAt   ≤ parent.expiresAt
child.depth       = parent.depth + 1 ≤ parent.maxDepth
child.categories  ⊆ parent.categories
child.vendors     ⊆ parent.vendors            (if parent restricts)
child.humanApprovalAbove ≤ parent.humanApprovalAbove
child.delegationAllowed ⇒ parent.delegationAllowed
```

**`isActive(id)`** walks ancestors with a bounded loop (`MAX_DEPTH_GLOBAL`, e.g. 3) — O(depth), never O(descendants). Returns false if any ancestor is revoked, suspended, or expired.

### 2.3 Backend services
| Service | Responsibility | Fail mode |
|---|---|---|
| Mission Capsule service | Canonicalize JSON (RFC 8785-style), compute `capsuleHash = keccak256(canonical JSON)`, validate schema, store full capsule privately | Reject partial writes (transactional) |
| Guardian | Evaluate intents against capsule + full ancestor chain; re-read on-chain status (never trust cache alone); sign EIP-712 attestations | **Fail closed**: any internal error → REVIEW/BLOCK, never APPROVE |
| Scope drift detector | LLM classifies free-text purchase description vs. task description, temperature 0, fixed label set, advisory only | Timeout/parse error → REVIEW |
| Delegation manager | Validates and signs delegation records against attenuation rules | Contract revert surfaces to caller |
| Black Box / audit service | Hash-chains every significant event per mission (`eventHash = keccak256(prevHash ‖ canonical(payload))`), anchors at milestones | Queue and retry anchors; append-only DB role (no UPDATE/DELETE grants) |
| Event indexer | Mirrors `MissionCreated`, `Delegated`, `Revoked`, `Spent`, escrow events into Postgres | Re-scan from last confirmed block |
| Evidence evaluator | Deterministic checks first, then LLM opinion for qualitative acceptance criteria; produces a signed report | Inconclusive → route to human |

### 2.4 Non-functional / security requirements
- **AI is never the final authority on money.** It may push a decision toward REVIEW/BLOCK, never toward APPROVE against a failing deterministic rule.
- Every fund-moving call requires `msg.sender == owner wallet` (human confirmation), enforced in `fund()`/`complete()`.
- Replay protection: nonces + deadlines + EIP-712 domain separation on capsules, intents, delegations, and attestations.
- Guardian attestations expire (`validUntil`) and are single-use.
- Only hashes/enums on-chain; task text, acceptance criteria, deliverables, and Guardian reasoning stay off-chain.
- Hash proves integrity of bytes, not correctness of content or real-world identity — state this explicitly in UI copy, never imply otherwise.
- Secrets only in gitignored `.env`; pre-commit secret scanner; no key ever committed.

---

## 3. App Flow

### 3.1 Product flow (dashboard) — happy path
```
Connect wallet (Base Sepolia)
        │
        ▼
Register/verify Agent A (ERC-8004 link or minimal registry; wallet signs challenge)
        │
        ▼
Owner fills Create Mission form → plain-English summary rendered
        │
        ▼
Owner signs EIP-712 typed data (MetaMask shows real fields, not hex)
        │
        ▼
createMission() confirmed on-chain → MissionCreated event → Black Box logs CREATED
        │
        ▼
Agent A (LangGraph) searches ServiceRegistry, compares vendors
        │
        ▼
Agent A delegates narrower sub-mandate to Agent B → delegate() → Delegated event
        │
        ▼
Agent B signs an Intent (vendor, amount, serviceId, nonce, deadline)
        │
        ▼
Guardian evaluates: identity → signature → ancestors active → budget → category →
                     vendor → delegation rules → (scope classifier, advisory only)
        │
   ┌────┴─────┐
   ▼          ▼
BLOCK      APPROVE / REVIEW
(reasons    │
 shown,    Time Machine preview (before/after, verdict)
 Black Box  │
 logs it)  Owner confirms funding in wallet (human, required)
            │
            ▼
        fund() → escrow holds DemoUSD → Funded event
            │
            ▼
        Provider does the work, uploads deliverable → submit(deliverableHash)
            │
            ▼
        Deterministic checks → evaluator agent produces signed report
            │
            ▼
        Owner confirms release in wallet (human, required)
            │
            ▼
        complete() → funds transferred → Completed event → Black Box logs SETTLED
            │
            ▼
        Lineage graph + Black Box replay show the full, verifiable chain
```

### 3.2 Product flow — attack path (what the demo actually proves)
```
Agent B (prompt-injected by a vendor page) proposes an out-of-category purchase
        │
        ▼
Guardian: CATEGORY_ALLOWED fails, VENDOR_ALLOWED fails → BLOCK
        │
        ▼
Black Box logs GUARDIAN_DECISION with hash chain + reasons
        │
        ▼
Owner opens lineage graph, sees the blocked node, clicks Revoke on Agent B's delegation
        │
        ▼
revoke() → isActive(B) = false for every descendant, instantly, O(depth)
        │
        ▼
Agent B retries with an old attestation → reverts on-chain: ANCESTOR_REVOKED
        │
        ▼
Agent A's own legitimate mandate is unaffected → continues normally
```

### 3.3 Marketing/landing site flow (public, no wallet required to browse)
```
Hero: 3D Mission Capsule, rotating / sealed
   → scroll pulls camera in, capsule cracks open revealing budget/category/expiry
        │
        ▼
Section: "Sign what an agent may do" (Mission Capsule explainer)
        │
        ▼
Section: "Delegation only narrows" (lineage graph mini-demo, static or scripted)
        │
        ▼
Section: "Watch it block a bad payment" — the StreamFlix/CleanCo attack-path clip,
         rendered as the continuous camera path through the one 3D scene
        │
        ▼
Section: "Pay on evidence, not claims" (escrow/evaluator explainer)
        │
        ▼
CTA: "See the live demo" → links into the actual dashboard (testnet) or a recorded demo
        │
        ▼
Footer: testnet banner, contract addresses on BaseScan, team, repo link
```

---

## 4. Schema

### 4.1 Mission Capsule (off-chain canonical JSON — signed, hashed, partially anchored)
```json
{
  "schema": "proofpay.mission-capsule/v1",
  "capsuleId": "cap_...",
  "owner": { "address": "0x...", "did": "did:pkh:eip155:84532:0x..." },
  "agent": { "agentId": 0, "registry": "eip155:84532:0x...", "wallet": "0x..." },
  "task": { "description": "string", "acceptanceCriteria": [{ "id": "", "type": "deterministic|llm_evaluator", "check": "" }] },
  "spending": { "token": "eip155:84532:0x...", "maxBudget": "uint", "perTxMax": "uint", "humanApprovalAbove": "uint" },
  "scope": { "allowedCategories": ["string"], "allowedVendors": ["0x..."], "forbiddenCategories": ["string"] },
  "time": { "notBefore": 0, "expiresAt": 0 },
  "delegation": { "allowed": true, "maxDepth": 1, "childBudgetCap": "uint", "childMustNarrowScope": true, "childMayRedelegate": false },
  "revocation": { "revocableBy": ["owner"], "autoRevokeOnFlag": false },
  "nonce": 0,
  "createdAt": 0,
  "signature": { "type": "eip712", "signer": "0x...", "value": "0x..." }
}
```

### 4.2 On-chain `Mission` struct
```solidity
struct Mission {
  address owner; address agent; bytes32 capsuleHash;
  uint128 budget; uint128 spent; uint128 allocated;
  uint64 expiresAt; uint8 depth; uint8 maxDepth;
  uint32 categoryBitmap; uint128 childBudgetCap; uint128 humanApprovalAbove;
  uint256 parentId; bool delegationAllowed;
}
```

### 4.3 Guardian decision (service output, logged to Black Box)
```json
{
  "decisionId": "dec_...",
  "decision": "APPROVE | REVIEW | BLOCK",
  "intentHash": "0x...",
  "missionId": 0,
  "chain": [{ "missionId": 0, "role": "owner-root" }],
  "checks": [{ "rule": "CATEGORY_ALLOWED", "pass": false, "expected": [], "got": "" }],
  "ai": { "scopeSimilarity": 0.0, "note": "advisory only" },
  "reasonPlain": "string",
  "attestation": null,
  "createdAt": 0
}
```

### 4.4 Audit event (Black Box, hash-chained per mission)
```json
{
  "seq": 0, "missionId": 0, "type": "MISSION_CREATED | DELEGATED | GUARDIAN_DECISION | FUNDED | SUBMITTED | SETTLED | REVOKED",
  "payload": {},
  "prevHash": "0x...", "eventHash": "0x...",
  "anchor": { "chain": "eip155:84532", "tx": "0x...", "block": 0 }
}
```

### 4.5 Escrow job
```json
{
  "jobId": 0, "missionId": 0, "client": "0x...", "provider": "0x...", "evaluator": "0x...",
  "budget": "uint", "status": "Open|Funded|Submitted|Completed|Rejected|Expired",
  "expiredAt": 0, "deliverableHash": "0x...", "reportHash": "0x..."
}
```

### 4.6 Postgres schema (entities and key relationships)
```
USERS (id, display_name)
  └─< WALLETS (id, user_id, address, chain_id)
  └─< AGENTS (id, owner_user_id, erc8004_agent_id, agent_wallet, name, status)
        └─< AGENT_CREDENTIALS (id, agent_id, type, proof_ref)
        └─< REPUTATION_METRICS (id, agent_id, category, metric, value)
  └─< MISSION_CAPSULES (id, onchain_mission_id, agent_id, capsule_json, capsule_hash, status, expires_at)
        └─< DELEGATION_RECORDS (id, parent_mission_id, child_mission_id, record_json, parent_signature)
        └─< TRANSACTIONS (id, mission_id, intent_hash, amount, status, tx_hash)
              └─< ESCROW_RECORDS (id, transaction_id, job_id, state)
                    └─< DELIVERABLES (id, escrow_id, file_ref, sha256_hash)
                          └─< EVIDENCE_REFS (id, deliverable_id, kind, hash)
                    └─< DISPUTES (id, escrow_id, state, resolution_hash)      -- roadmap, schema reserved only
              └─< POLICY_DECISIONS (id, transaction_id, decision, checks_json)
        └─< AUDIT_EVENTS (seq PK, mission_id, type, payload, prev_hash, event_hash, anchor_tx)
```

Key invariants to test (Foundry fuzz + unit):
- `spent + allocated ≤ budget` for every mission.
- `Σ child budgets ≤ parent budget` across all children of one parent.
- `escrow balance == Σ funded-but-unsettled job budgets`.
- `isActive(child) == false` immediately after any ancestor is revoked, suspended, or expired — same block.

---

## Open items before this can be built against
- Confirm the exact ERC-8004 Identity/Reputation Registry addresses on Base Sepolia before wiring `AGENTS.erc8004_agent_id` — do not hard-code from any prior document (per earlier fact-check: registries are deployed but addresses must be re-verified, not assumed).
- Team size and role split (TRD §2.3 assumes the P1–P4 split from SKILL.md §17; confirm actual team count).
- Decide ERC-8004 integration vs. a minimal custom `AgentRegistry` by hour 4 of the build — don't leave it open past that gate.
