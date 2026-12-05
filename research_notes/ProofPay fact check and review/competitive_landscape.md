# Competitive Landscape: Agent Payment Authorization / Spend Governance (as of late Nov 2026)

Scope note: excludes Google AP2, MetaMask Delegation Toolkit/ERC-7710/7715, ERC-8183, ERC-8004, and Coinbase x402 per assignment — these are already documented elsewhere.

## What does Skyfire concretely offer? Is it live or vaporware?

### Takeaway
Skyfire is a live, funded (if modestly: ~$9.5M total through 2024) agent-payments/identity company whose core shipped product is "KYA" (Know Your Agent) identity tokens plus "pay"/"kya-pay" payment-authorization tokens. Per-transaction/per-wallet spending limits are documented but Skyfire's own docs say the granular (daily/weekly/monthly/yearly, dashboard+API-managed) spending-limit feature is **not yet publicly available** — i.e., still gated/beta as of the sources found. No official documentation of a tamper-evident audit trail was found; a claim about an "immutable log" exists only on a low-authority Binance Square post and should be treated as unverified.

### Cited Findings
- Skyfire raised an $8.5M seed in August 2024; Coinbase Ventures and a16z's CSX added strategic funding, bringing total to $9.5M — [TechCrunch](https://techcrunch.com/2024/08/21/skyfire-lets-ai-agents-spend-your-money); [The Block](https://www.theblock.co/post/322742/coinbase-ventures-and-a16zs-csx-bring-skyfires-total-funding-raised-to-9-5-million)
- Skyfire exited beta with an "enterprise-ready payment network" offering programmatic wallets available automatically on signup, funded via card/ACH/wire/USDC on Base — [FF News](https://ffnews.com/newsarticle/paytech/skyfire-exits-beta-with-enterprise-ready-payment-network-for-ai-agents/)
- Skyfire's token model: `kya` (identity), `pay` (payment authorization), `kya-pay` (combined identity+payment) — [Nevermined review of Skyfire](https://nevermined.ai/blog/skyfire-review)
- Skyfire payment tokens limit a transaction to an authorized amount rather than exposing full buyer wallet balance; Skyfire is rolling out "just-in-time" decisioning for real-time human approval of high-value transactions — [PYMNTS](https://www.pymnts.com/artificial-intelligence-2/2025/skyfire-launches-ai-agent-checkout/)
- Skyfire's own docs on "Agent Spending Limits" (account- and wallet-level, daily/weekly/monthly/yearly caps plus per-transaction cap, managed via dashboard or API) explicitly state: "This functionality isn't publicly available yet. Reach out ... if you'd like an early look." — [Skyfire docs](https://docs.skyfire.xyz/docs/agent-spending-limits)
- KYA is described (by a third party, ATXP) as checking agent identity, the delegation chain back to the controlling human/org, and capability limits before payment — this is a general description of the KYA standard, not a confirmed, shipped Skyfire feature — [ATXP blog](https://atxp.ai/blog/know-your-agent-kya-explained)
- A March 2026 CB Insights item notes a planned integration bringing Skyfire's open KYA protocol to F5's Application Delivery and Security Platform (ADSP), with availability planned for April 30, 2026 — [CB Insights](https://www.cbinsights.com/company/skyfire)
- Claim of an "immutable log" for transaction audit trail appears only on a Binance Square post — low-authority, unverified — [Binance Square](https://www.binance.com/square/post/35591676280545)

### Inferences
- Skyfire's public narrative (identity + payment authorization + emerging just-in-time human approval) maps to (a) task-ish/identity-scoped tokens and (c) some pre-execution human-in-loop checks, but the granular budget/mandate feature is still gated access, and there's no demonstrated evidence-gated escrow release or tamper-evident audit trail in primary sources. Skyfire is a serious identity+payment-authorization layer, not (yet, publicly) a full spend-governance + escrow + audit platform.

### Gaps
- No primary-source (Skyfire docs/blog) confirmation of an audit-trail feature.
- No confirmed 2026 funding round beyond the 2024 $9.5M total; searches did not surface a Series A/B for Skyfire specifically.
- Unclear whether "just-in-time decisioning" is shipped broadly or only piloted with select partners.

## Other named competitors: what do they concretely offer, shipped vs. not?

### Takeaway
A wave of 2025–2026 startups and card networks are building pieces of the "agent spend governance" stack — wallets with delegated credentials and spend limits (Payman, Nekuda, Circle Agent Stack), bank-charter-seeking agent-native financial infrastructure (Catena Labs), and network-level mandate/token systems (Visa Intelligent Commerce, Mastercard Agent Pay). None of these, per available sources, combines pre-execution policy enforcement with evidence-gated escrow release and a tamper-evident audit trail — they are predominantly focused on identity, delegated credentials, and spend limits/authorization, not outcome-verified settlement.

### Cited Findings
- **Payman**: Provides per-agent wallets isolated from a business's main funds, API for wallet creation/funding/payments/balance queries; funding figures conflict across aggregators ($12.57M per CB Insights investors incl. Coinbase, Visa, Boost VC vs. $4.2M seed per another aggregator with YC) — [dupple.com review](https://dupple.com/reviews/payman); [CB Insights](https://www.cbinsights.com/company/payman-ai); figures unverified/conflicting, flagged explicitly.
- **Nekuda**: NY-based, raised $5M seed (May 2025) led by Madrona Ventures, with Amex Ventures and Visa Ventures participating; offers "Agent Wallet" (delegate payment credentials to an AI agent) and an authorization layer for spending limits/approvals; expects to integrate with Visa Intelligent Commerce — [CrowdFund Insider](https://www.crowdfundinsider.com/2025/05/239660-fintech-startup-nekuda-secures-funding-led-by-madrona-ventures-to-enable-agentic-payments/); [Madrona](https://www.madrona.com/agents-need-a-payment-stack-nekuda-is-building-it)
- **Catena Labs**: Boston-based, founded/led by Circle co-founder Sean Neville; building "Agent Commerce Kit" (open-source: agent identity, payments, receipts, human oversight) and pursuing a national trust bank charter from the OCC to hold funds/process agent payments; a participant in Mastercard's Agent Pay for Machines; funding reports conflict ($18M earlier vs. $30M Series A, with date conflict between May 2025 and May 2026 across sources) — [Fortune](https://fortune.com/2026/05/20/catena-labs-series-a-sean-neville-ai-native-bank/); [The Block](https://theblock.co/news/deals/2026-05-20-catena-labs-lands-30-million-series-a-files-for-national-trust-bank-charter-to-underpin-agentic-finance-402029); [Catena blog on Mastercard](https://catena.com/blog/catena-supports-mastercard-agent-pay-for-machines). Per sources, Catena had "not yet released a product" beyond the open-source kit as of mid-2025, later opening invite-only platform access letting humans set guardrails for AI surrogates' money movement.
- **Circle Agent Stack**: Launched May 11, 2026; agent wallets with per-agent transfer limits, recipient allowlists, contract blocklists, 2-of-2 MPC custody (user retains custody), sanctions screening before on-chain submission, session keys/delegated permissions, and "aggregate budgets" when multiple agents share funds (to prevent double-spending of the same allowance); integrates x402 and "Gateway Nanopayments" for sub-cent gas-free USDC — [Circle blog](https://www.circle.com/blog/how-ai-agents-hold-and-spend-money); [Circle dev docs](https://developers.circle.com/agent-stack/agent-wallets); [Circle pressroom](https://circle.com/pressroom/circle-launches-ai-infrastructure-to-power-the-agentic-economy). Circle's own CFO Jeremy Fox-Geen called agentic payments "more of a roadmap issue," signaling early-stage maturity — [American Banker](https://www.americanbanker.com/payments/news/how-usdc-issuer-circle-is-embracing-agentic-commerce).
- **Visa Intelligent Commerce (VIC)**: Network-level "payment mandates": user approves a purchase instruction (Passkey-authenticated), agent converts instruction into structured mandate(s); Visa validates each transaction against the mandate (merchant match, decline threshold, recurrence frequency/expiry); no endpoint to modify a mandate — agent must cancel and recreate; requires onboarding to Trusted Agent Protocol, Visa Token Service, Visa Payment Passkeys; Visa explicitly states the product is still "in the process of development and deployment," not available in all markets — [Visa developer docs](https://developer.visa.com/docs/visa-intelligent-commerce/workflows); [Visa use case](https://developer.visa.com/use-cases/visa-intelligent-commerce-for-agents)
- **Mastercard Agent Pay**: Announced April 29, 2025; introduces "Agentic Tokens" extending existing tokenization (Payment Passkeys); requires registered/verified "trusted" agents; consumer sets purchase limits; Microsoft is a launch partner, IBM working on B2B via watsonx Orchestrate, Braintree/Checkout.com enhancing tokenization — all from Mastercard's own press release (company framing, not independently verified rollout progress) — [Mastercard newsroom](https://newsroom.mastercard.com/news/press/2025/april/mastercard-unveils-agent-pay-pioneering-agentic-payments-technology-to-power-commerce-in-the-age-of-ai)
- **Stripe + OpenAI Agentic Commerce Protocol (ACP)**: Launched September 2025 alongside ChatGPT Instant Checkout; open-source, Apache 2.0, community-designed at agenticcommerce.dev; uses a "Shared Payment Token" so ChatGPT can trigger payment without seeing card details; merchant remains merchant-of-record; later expanded into "Agentic Commerce Suite" (hosted ACP endpoint, low-code). ACP is about checkout/payment execution for agent-driven commerce, not a spend-governance/mandate-depth/escrow system — [Stripe newsroom](https://stripe.com/newsroom/news/stripe-openai-instant-checkout); [Stripe blog on Suite](https://stripe.com/blog/agentic-commerce-suite)
- **PayPal Agent Toolkit**: Developer library (TS/Python) connecting PayPal APIs (orders, invoices, subscriptions, shipment tracking, disputes) to agent frameworks (OpenAI Agents SDK, Vercel AI SDK, MCP, LangChain, CrewAI, Bedrock); announced April 2025, quickstart guide June 2025, docs updated June 2026. This is a payment-execution SDK, not a spend-governance/mandate/escrow product — [PayPal developer blog](https://developer.paypal.com/community/blog/paypal-agentic-ai-toolkit/); [GitHub](https://github.com/paypal/agent-toolkit/)

### Inferences
- The competitive field clusters into three layers that nobody has yet fully vertically integrated: (1) identity/KYA + delegated credentials (Skyfire, Catena's Agent Commerce Kit, Circle session keys), (2) network-level mandate/token authorization at point-of-sale (Visa VIC, Mastercard Agent Pay, Stripe ACP, PayPal toolkit), and (3) emerging evidence-gated escrow/settlement research (TessPay, IETF VCAP draft) that is explicitly *not yet implemented* by any shipping product found.
- Card-network "mandates" (Visa/Mastercard) are pre-execution authorization checks at the payment-network level (merchant match, amount threshold, recurrence), which is a real form of "pre-execution policy enforcement," but these systems check payment-instrument-level rules, not task-specific delivered-evidence verification, and have no escrow/evidence-release step.
- Catena Labs is the most "bank-like" overlap risk long-term (given its OCC trust-bank charter ambitions and Agent Commerce Kit covering identity+payments+receipts+human oversight), but as of the gathered sources it has not shipped evidence-gated escrow or a tamper-evident audit trail — receipts and human-oversight hooks are closer to compliance logging than cryptographic audit trails.

### Gaps
- Could not verify Payman's funding figures with a single authoritative source (conflicting $12.57M vs ~$4.2M figures); Crunchbase page returned no usable data.
- Could not confirm exact current rollout/customer-count for Visa VIC, Mastercard Agent Pay, or Stripe ACP (all company-sourced, no independent/journalistic verification of live transaction volumes found in this research pass).
- Found no direct, Crunchbase-sourced funding figures for Circle's Agent Stack (it's a product launch by an already-large company, not a funded startup).

## Does any single competitor combine ALL FIVE: (a) task-specific expiring budget/scope mandates, (b) enforced delegation that only narrows authority down a chain, (c) pre-execution policy checks before funds move, (d) evidence-gated escrow settlement, (e) tamper-evident, replayable audit trail?

### Takeaway
No shipped, live commercial product found in this research combines all five. The closest conceptual match is **TessPay**, an arXiv-published research proposal (not a deployed product), which explicitly claims (a), (d), and (e), but only partially addresses (c) and explicitly does NOT address (b) (delegation-depth/budget attenuation is listed only as unbuilt future work). The IETF Internet-Draft VCAP (draft-stone-vcap) is a similar early-stage, non-adopted escrow-standard proposal, also not a product.

### Cited Findings
- TessPay ("Verify-then-Pay Infrastructure for Trusted Agentic Commerce") uses Intent/Cart/Payment Mandates (task-specific, stored in an audit trail) = supports (a) — [arXiv 2602.00213](https://arxiv.org/html/2602.00213)
- TessPay's "User Agent" enforces budget limits, rail selection, time windows per user preference, and A-JWT tokens are scoped to a workflow step — a partial, not fully specified, pre-execution policy engine = partial (c) — same source
- TessPay explicitly lists a "delegation_chain" claim only as a **future-work item** for peer review — i.e., delegation-depth/budget attenuation across a chain is NOT implemented = (b) unmet — same source
- TessPay funds are released only when a "Proof of Task Execution" (PoTE) satisfies verification predicates (TLSNotary receipts, TEE attestations, A-JWT verification) = supports (d) — same source
- TessPay records mandates and lifecycle events as "audit rails" with Merkle roots anchored on-chain = supports (e) — same source
- TessPay paper reports no implementation benchmarks, no empirical evaluation, no live deployment; describes itself as architecture + "representative" use cases — i.e., vaporware/proposal stage, not shipped — same source
- TessPay explicitly frames itself as complementary to, not a replacement for, AP2: it says AP2 "functions strictly as a messaging layer," relies on traditional rails, assumes merchant honesty, and has no mechanism to verify execution before funds are captured — same source
- A separate arXiv paper (2511.15712, "Secure Autonomous Agent Payments") proposes DIDs + verifiable credentials encoding spending caps, allowed payees, and expiry, checked by a smart contract per payment, with on-chain revocation — also a research proposal, not a product — [arXiv 2511.15712](https://arxiv.org/pdf/2511.15712)
- IETF Internet-Draft VCAP (draft-stone-vcap, dated March 2026) defines an escrow flow for agent-to-agent payments where funds are released/refunded based on independent verification of delivered work; this is an **individual submission**, not an adopted IETF standard — [IETF draft-stone-vcap-01](https://datatracker.ietf.org/doc/html/draft-stone-vcap-01)
- "Verifiable Intent" is a separate SD-JWT-based authorization framework with selective disclosure, referenced in the agent financial-risk-management literature — [arXiv 2604.03976](https://arxiv.org/pdf/2604.03976)

### Inferences
- The specific five-part combination the user describes as ProofPay's differentiator (task-specific mandates + enforced-narrowing delegation + pre-execution policy + evidence-gated escrow + tamper-evident audit) does not currently exist as a shipped, named commercial competitor. It exists only in early-stage academic/draft-standard form (TessPay, VCAP, arXiv 2511.15712), none of which has demonstrated a working implementation, funding, or commercial traction in the sources found.
- The genuine competitive risk is not a single all-in-one competitor today, but (1) the card networks' mandate systems maturing to add evidence/escrow (Visa/Mastercard both explicitly describe their programs as "in development"), and (2) the research proposals (TessPay/VCAP) being picked up and productized by a funded startup — none of the funded startups found (Skyfire, Payman, Nekuda, Catena) have publicly announced an escrow-settlement or delegation-depth-attenuation roadmap as of the sources gathered.

### Gaps
- Could not determine whether TessPay or VCAP authors are affiliated with or spinning out a funded startup — worth a follow-up search specifically on author affiliations/company names behind arXiv 2602.00213 and draft-stone-vcap if that risk needs to be ruled out.
- Could not find hackathon/Web3-native projects that combine verifiable credentials AND escrow AND agent-specific delegation in one project; the closest ETHGlobal projects (EthCredit, Kroxy, AgentPact, Chainlink Agent, OkayOkayOkay) each cover only escrow+evidence-release for agent-to-agent jobs (via x402/USDC/arbitration), with EthCredit also adding DIDs for agent identity — but none described a budget-attenuating delegation chain or an expiring task-specific mandate system layered on top. See below for details.

## Blockchain/Web3-native competitors (hackathon/funded/protocol proposals) targeting "AI agent spend governance" via decentralized identity/verifiable credentials

### Takeaway
Several 2025–2026 ETHGlobal hackathon projects combine escrow + evidence-of-delivery for agent payments, and one (EthCredit) adds agent DIDs, but none found combines full VC-based spend governance (expiring mandates + delegation-depth narrowing) with escrow in a single project. These are hackathon-stage, not funded startups or production protocols.

### Cited Findings
- **EthCredit**: "Opacus Escrow V2" vault system locks task bounties/commissions in native USDC, released only on cryptographically secure proof of delivery; every deployed agent is provisioned a Decentralized Identifier (DID) via the "Opacus Agent SDK" — [ETHGlobal showcase](https://ethglobal.com/showcase/ethcredit-avd5q)
- **Kroxy**: Holds USDC in escrow for agent-to-agent jobs until completion verified by a three-judge check, then settles on-chain automatically or opens a dispute — [GitHub](https://github.com/JoshuaA1292/Kroxy)
- **AgentPact**: Employer agent locks USDC payment into escrow; worker agent posts a "skin in the game" bond; an arbitrator reviews work before release — [ETHGlobal showcase](https://ethglobal.com/showcase/agent-pact-46m1i)
- **Chainlink Agent** (Chainlink Hack 2026): Uses x402 payment challenges (HTTP 402) plus on-chain escrow for AI agents buying data; a settlement verifier checks delivery before finalizing payment — [Chainlink Hack 26](https://chain.link/hack-26/projects/chainlink-agent)
- **OkayOkayOkay**: A dispute-resolution platform layered on x402 payments; buyer funds held in escrow while a dispute is open — [ETHGlobal showcase](https://ethglobal.com/showcase/okayokayokay-043ic)
- **Meets ETH**: Used W3C-standard verifiable credentials (JSON-LD) to authorize card payments on-chain — explicitly not built for AI agents — [ETHGlobal showcase](https://ethglobal.com/showcase/meets-eth-qtzav)
- A separate open-standard effort, "KYE Protocol" ("banking-grade," v1.0), and "KYAPay"/Apify's writeup on it, describe themselves as a trust layer for AI commerce combining identity verification concepts similar to Skyfire's KYA — found via search but not deeply vetted in this pass; flagged for follow-up — [KYE Protocol](https://kye-protocol.github.io/); [Apify blog on KYAPay](https://blog.apify.com/ai-commerce-kyapay/)

### Inferences
- The Web3/hackathon ecosystem is actively exploring "escrow + proof-of-delivery" for agent-to-agent payments (a close cousin of evidence-gated settlement), largely independent of the AP2/x402/ERC-8004 stack already known to the user, but these remain hackathon-stage prototypes with no evidence of funding, production deployment, or combination with full delegation-depth-narrowing mandate systems.

### Gaps
- Did not independently vet KYE Protocol / KYAPay claims beyond search snippets — recommend a dedicated follow-up fetch of https://kye-protocol.github.io/whitepaper.pdf if this protocol needs deeper diligence.
- No funding or production-traction data found for any of the ETHGlobal hackathon projects (expected, as hackathon projects are rarely funded/launched).

## Funding/traction summary table (for quick reference)

| Company/Project | Type | Funding (as reported, with caveats) | Status |
|---|---|---|---|
| Skyfire | Startup | $9.5M total (2024, seed + strategic add-on) — [The Block](https://www.theblock.co/post/322742/coinbase-ventures-and-a16zs-csx-bring-skyfires-total-funding-raised-to-9-5-million) | Live network; granular spending-limits feature not yet public per Skyfire's own docs |
| Payman | Startup | Conflicting: $12.57M (CB Insights) vs ~$4.2M seed (other aggregator); unverified | Live wallet product (per vendor/review sites) |
| Nekuda | Startup | $5M seed, May 2025, led by Madrona, w/ Amex Ventures, Visa Ventures — [CrowdFund Insider](https://www.crowdfundinsider.com/2025/05/239660-fintech-startup-nekuda-secures-funding-led-by-madrona-ventures-to-enable-agentic-payments/) | Early; integrating toward Visa VIC |
| Catena Labs | Startup | $18M earlier round and/or $30M Series A (date conflict: May 2025 vs May 2026 across sources) — [Fortune](https://fortune.com/2026/05/20/catena-labs-series-a-sean-neville-ai-native-bank/) | Open-source Agent Commerce Kit shipped; OCC trust-bank charter pending; invite-only platform access opened |
| Circle Agent Stack | Big-co product | N/A (Circle is public/established) | Launched May 11, 2026; live dev docs; CFO calls agentic payments "roadmap," i.e. early |
| Visa Intelligent Commerce | Big-co network program | N/A | Visa states still "in process of development and deployment," not all markets |
| Mastercard Agent Pay | Big-co network program | N/A | Announced April 2025; press-release framing only, no independently verified rollout data found |
| Stripe + OpenAI ACP | Big-co/standard | N/A | Live (Sept 2025 launch, Etsy/Shopify checkout in ChatGPT); later expanded to Agentic Commerce Suite |
| PayPal Agent Toolkit | Big-co SDK | N/A | Live developer toolkit since April 2025 |
| TessPay | Research proposal | N/A / no funding found | arXiv paper only, no implementation reported |
| IETF VCAP draft | Standards proposal | N/A | Individual Internet-Draft, not adopted |
| EthCredit / Kroxy / AgentPact / Chainlink Agent / OkayOkayOkay | Hackathon projects | N/A | Hackathon-stage prototypes |

## Overall note on sourcing quality
Several funding and date figures conflicted across secondary aggregators (Payman funding amount; Catena Labs round size and date). These are flagged inline above rather than resolved, per instructions not to silently pick a side when sources conflict. Mastercard and Visa claims are sourced primarily from the companies' own press/developer materials; no independent journalistic verification of rollout scale was found in this pass.
