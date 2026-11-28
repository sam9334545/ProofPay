# AI Agent Identity, Delegation & Escrow Standards — Status Check (as of late November 2026)

## ERC-8004 ("Trustless Agents") — is it still Draft? Are Identity/Reputation Registries deployed? Is Validation Registry still pulled back for rework?

### Takeaway
ERC-8004 is **still formally a Draft EIP** (no Review/Last Call/Final status change found), but — contrary to a "nothing has moved since 2025" assumption — the Identity and Reputation Registries now have **real singleton deployments across ~25 mainnets and ~25 testnets** per the official contracts repo, and press coverage says a coordinated "mainnet launch" event happened in late January 2026. The Validation Registry is explicitly still described as under active rework, not finalized. Independent academic analysis (mid-2026) found most on-chain registrations are inactive placeholders, so "deployed" should not be read as "adopted/active."

### Cited Findings
- The EIP page (eips.ethereum.org/EIPS/eip-8004) is labeled "⚠️ Draft" under Standards Track: ERC, created 2025-08-13, with no Review/Last Call/Final marking. — [eips.ethereum.org/EIPS/eip-8004](https://eips.ethereum.org/EIPS/eip-8004)
- The EIP text itself gives no deployment addresses (only placeholder examples like `eip155:1:0x742...`); Validation Registry in the EIP is described functionally (owner/operator requests validation, validator responds 0–100, incentives/slashing left to external protocols) with no mention of being pulled back. — [eips.ethereum.org/EIPS/eip-8004](https://eips.ethereum.org/EIPS/eip-8004)
- The `erc-8004/erc-8004-contracts` GitHub repo (244 stars, 116 forks, 38 open issues, 26 open PRs, 136 commits on master as viewed) lists **the same deployed address per registry type across many chains**: Identity Registry `0x8004A169…2e539a432` on mainnets and `0x8004A818…A494BD9e` on testnets; Reputation Registry `0x8004BAa1…E9b63` on mainnets and `0x8004B663…388713` on testnets — covering roughly 25 mainnets (Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche, BSC, etc.) and roughly 25 testnets (Sepolia, Base Sepolia, Polygon Amoy, Monad Testnet, Hedera Testnet, etc.), with "More chains coming soon." — [github.com/erc-8004/erc-8004-contracts](https://github.com/erc-8004/erc-8004-contracts) (addresses not independently verified on-chain by this research)
- The same repo's README explicitly flags the **Validation Registry as "still under active update and discussion with the TEE community,"** with a revised spec promised "later this year" (date of that statement not pinned down). — [github.com/erc-8004/erc-8004-contracts](https://github.com/erc-8004/erc-8004-contracts)
- The Block reported (article dated Jan 28, 2026) that Ethereum said ERC-8004 would go live on mainnet "soon," with a co-author (Marco De Rossi) saying the launch would be "probably around Thursday 9am ET" (i.e., ~Jan 29, 2026); the article describes Identity, Reputation, and Validation registries conceptually but does not confirm which, if any, were already live, and does not state the EIP's formal status. — [theblock.co](https://www.theblock.co/post/387345/ethereum-ai-agentic-economy-mainnet)
- A web-search synthesis (not independently verified against primary sources) describes an "8004 Launch Day" mainnet event tracked for March 17, 2026, and a mid-2026 academic study (Ethereum, BSC, Base) finding only 3–15% of registrations expose a valid registration file with a live service endpoint, and that after removing Sybil-flagged feedback, 15.8%–86.8% of rated agents (depending on chain) had no valid feedback left. — secondary/aggregated search summary, original study not directly fetched; flagged as **unverified, treat with caution**.

### Inferences
- "Still Draft" and "deployed on testnet/mainnet" are not mutually exclusive here: EIPs commonly get real-world reference deployments while the standardization text is still Draft. The practical state as of Nov 2026 is: Draft standard + live Identity/Reputation contracts on many chains + Validation Registry still unsettled.
- The gap between "deployed" and "actually used" is large per the cited academic figures — this matters for anyone citing ERC-8004 as evidence of mature on-chain agent trust infrastructure.

### Gaps
- Could not independently verify the listed contract addresses on-chain (e.g., via a block explorer) within this research pass.
- Could not pin an exact, confirmed date for the "mainnet launch" (Jan 28–29 vs. March 17, 2026 "Launch Day" — these may refer to different events, e.g., informal rollout vs. a marketed event) — flag as unresolved discrepancy.
- Could not directly access the mid-2026 academic study (arxiv.org/abs/2606.26028 appeared in search results) to verify the Sybil/activity statistics firsthand; relayed via a search-engine synthesis only.
- No confirmation found of whether the Validation Registry has since been finalized/redeployed after Nov 2025 — as of the sources found, it remains explicitly "under active update," i.e., not finalized.

---

## ERC-8183 ("Agentic Commerce" escrow) — still Draft? "No official deployment yet"? Forum criticism?

### Takeaway
ERC-8183 is **still a Draft EIP**, created 2026-02-25 (notably, this is *after* the Sept–Nov 2025 window the task references — meaning ERC-8183 did not even exist as a numbered EIP until early 2026; any "Sept-Nov 2025" announcement referenced in a brief for this EIC must be describing an earlier precursor/informal proposal, not the formal EIP). The "no official deployment yet" characterization is **now stale**: the erc8183 Rust crate docs (v0.4.0) list a live deployment on **Monad Mainnet** (chain ID 143, with USDC as payment token). Ethereum Magicians and CryptoSlate commentary critical of the standard (it doesn't solve evaluator trust, disputes, or identity) is confirmed to exist.

### Cited Findings
- EIP-8183 page: status **Draft**, Standards Track ERC, created **2026-02-25** by Davide Crapis, Bryan Lim, Tay Weixiong, and Chooi Zuhwa; requires EIP-20. No deployment addresses are given on the EIP page itself. — [eips.ethereum.org/EIPS/eip-8183](https://eips.ethereum.org/EIPS/eip-8183)
- Mechanics: a job has an escrowed budget and four states (Open, Funded, Submitted, Terminal); only a designated evaluator can mark a job completed; expired jobs are treated like rejected jobs, with escrow refunded to the client; optional "hook" contracts can run logic before/after state transitions. — [ercs.ethereum.org/ERCS/erc-8183](https://ercs.ethereum.org/ERCS/erc-8183); [Ethereum Magicians](https://ethereum-magicians.org/t/erc-8183-agentic-commerce/27902); [MEXC/Metaverse Post](https://www.mexc.com/news/893414)
- Origin: Virtuals Protocol and the Ethereum Foundation's dAI team are credited with announcing it jointly. — [Turnkey blog](https://www.turnkey.com/blog/erc-8183-trustless-agent-ai)
- Forum criticism: commenters on Ethereum Magicians argue escrow is a well-understood primitive and that the "agentic" framing is aspirational since the standard doesn't define what an "agent" actually is. — [Ethereum Magicians thread](https://ethereum-magicians.org/t/erc-8183-agentic-commerce/27902)
- CryptoSlate: the standard "does not by itself solve evaluator trust, disputes, or agent identity," and frames ERC-8004 as the piece expected to address identity/reputation instead. — [CryptoSlate](https://cryptoslate.com/ai-agents-can-talk-use-tools-and-pay-but-crypto-wants-to-control-the-escrow-moment/)
- The erc8183 Rust crate (docs.rs, v0.4.0) **Deployments section lists a Monad Mainnet deployment** (chain ID 143) with a contract address, USDC payment token, and a Socialscan explorer link — no testnet deployment is listed on that page, and the README does not label the EIP's formal status or claim the SDK is audited/production-ready (it instead says "See SECURITY.md before production use"). — [docs.rs/crate/erc8183/0.4.0/source/README.md](https://docs.rs/crate/erc8183/0.4.0/source/README.md)
- A public reference escrow implementation is attributed to AgentLux on GitHub. — [github.com/agentlux/erc-8183](https://github.com/agentlux/erc-8183)

### Inferences
- The "no official deployment yet" line (which the task brief treats as a known prior-state claim) is **outdated by the time of this research** — there is now at least one named mainnet deployment (Monad), though it's unclear whether this is "official" in the sense of an EIP-sanctioned reference deployment or simply the first adopter going live.
- Since EIP-8183's own creation date (2026-02-25) postdates the Sept-Nov 2025 window, any announcement that the user/brief associates with that window likely refers to an earlier draft/concept (possibly discussed informally before the EIP number was assigned) rather than the current numbered EIP text.

### Gaps
- Could not confirm whether a Sepolia or other testnet deployment also exists (only Monad Mainnet was found in the sources checked).
- Could not find the EIP's "last updated" date (only "created").
- Did not independently verify the Monad Mainnet contract address against a block explorer.
- Could not locate the original Sept-Nov 2025 announcement this task brief seems to presuppose; it may not exist under the ERC-8183 number specifically.

---

## ERC-7710 / ERC-7715 (MetaMask Delegation Toolkit) — current status

### Takeaway
Both standards remain supported in MetaMask's Delegation Toolkit, but the **redemption side (ERC-7710) is still explicitly labeled "experimental"** and documentation shows some inconsistency/staleness between older "Alpha" materials and newer quickstarts — i.e., this has not visibly progressed to a stable/production designation since the 2025 announcements.

### Cited Findings
- MetaMask's ERC-7710 "Redeem delegations" docs page states redemption functions are "an experimental feature and may change in future releases." — [docs.metamask.io/delegation-toolkit/experimental/erc-7710-redeem-delegations](https://docs.metamask.io/delegation-toolkit/experimental/erc-7710-redeem-delegations)
- ERC-7715 is supported in the Toolkit; using it requires MetaMask Flask 13.5.0+ and the requesting account to be a MetaMask smart account. — [docs.metamask.io/delegation-toolkit/get-started/erc7715-quickstart](https://docs.metamask.io/delegation-toolkit/get-started/erc7715-quickstart); [docs.metamask.io/delegation-toolkit/concepts/erc7715](https://docs.metamask.io/delegation-toolkit/concepts/erc7715)
- Documentation inconsistency found: one quickstart says only the native-token-stream permission type is supported, while the ERC-7715 concepts page says both ERC-20 token and native-token permission types are supported; an older quickstart references an older MetaMask Flask version (12.14.2) than the newer one (13.5.0) — suggesting unresolved doc drift rather than a clean version history.
- A separate MetaMask developer page still describes the feature set as a "gated Alpha," which appears outdated relative to the newer docs — i.e., no single, unambiguous "this is now stable" statement was found.
- ethereum.org's ecosystem listing for the "Delegation Framework (Gator)" shows a "reviewed" date of September 2026, Apache-2.0 licensed. — [ethereum.org/developers/tools/metamask-delegation-framework-gator](https://ethereum.org/developers/tools/metamask-delegation-framework-gator/)

### Inferences
- No evidence of either ERC progressing to Final/Last Call at the Ethereum standards level, nor of MetaMask dropping the "experimental" label for delegation redemption — treat as effectively unchanged in status terms since the 2025 period, just with continued iteration/documentation churn.

### Gaps
- Could not find the exact ERC-7710/7715 EIP statuses on eips.ethereum.org directly (search returned only MetaMask doc pages); recommend a direct fetch of eips.ethereum.org/EIPS/eip-7710 and eip-7715 if precise EIP-track status is needed for the final report.
- No dated 2026 MetaMask changelog/release notes were found confirming when "experimental" might be lifted.

---

## Google AP2 (Agent Payments Protocol) — adoption/updates since Sept 16, 2025 launch

### Takeaway
AP2 launched Sept 16, 2025 with broad merchant/financial-partner backing; by mid-2026 secondary sources (not independently confirmed against Google primary sources) describe a governance handoff to the FIDO Alliance and a small number of named production deployments — but this research could not verify those claims against a primary Google or FIDO announcement, so they should be treated as provisional.

### Cited Findings
- At launch (Sept 16, 2025), AP2 was described as an open protocol for agent-initiated purchases (Intent Mandate / Cart Mandate / Payment Mandate structure, per the task's own framing — not independently re-verified from the Cloud blog in this pass) with support from 60+ merchants and financial institutions including Mastercard, American Express, and PayPal; Digital Commerce 360 named Salesforce, Shopify, Cloudflare, and Etsy as early adopters. — [TechCrunch](https://techcrunch.com/2025/09/16/google-launches-new-protocol-for-agent-driven-purchases), [Digital Commerce 360](https://www.digitalcommerce360.com/2025/09/19/google-ai-payments-protocol-ap2/)
- One secondary source (Spark.money, undated precisely but referencing mid-2026) claims Google donated AP2 to the FIDO Alliance for vendor-neutral governance in **April 2026**, and that by mid-2026 there were three named production deployments, including a PayPal wallet integration with Google Cloud's Conversational Commerce Agent. — [Spark.money](https://www.spark.money/research/google-ap2-agent-payment-protocol) — **unverified against a primary source; treat with caution**.
- Analyst commentary flags adoption friction: enterprises have payment workflows deeply tied to ERP/procurement/supply-chain systems, which could slow uptake; adoption is expected to hinge on developer uptake and merchant economics. — [Constellation Research](https://www.constellationr.com/blog-news/insights/googles-agent-payments-protocol-fleshes-out-ai-agent-commerce)
- A Digital Transactions page carries a page-header date of **July 2026** while its article content covers the 2025 launch — i.e., a plausible case of a syndicated/republished 2025 story being redated; cited status claims from such pages should be treated as describing the 2025 launch, not new 2026 developments. — [digitaltransactions.net](https://www.digitaltransactions.net/google-launches-its-agent-payments-protocol-to-validate-ai-agents-are-making-purchases/)

### Inferences
- The primary-source trail (Google Cloud blog, AP2 GitHub repo) was not directly fetched in this pass; the 2026 "FIDO donation" and "three production deployments" claims rest on a single secondary source and should not be presented as confirmed fact in the final report without further primary-source verification.

### Gaps
- Did not fetch cloud.google.com/blog directly or the AP2 GitHub repo in this pass — recommend doing so before finalizing any claim about governance handoff or protocol spec changes.
- Could not independently confirm the "60+ merchants" / Mastercard/Amex/PayPal partner claims beyond the original Sept 2025 TechCrunch coverage (i.e., no fresher 2026 primary confirmation found).

---

## Coinbase x402 — adoption/usage since May 6, 2025 launch

### Takeaway
x402 shows substantial **cumulative** growth (100M+ transactions on Base by Q1 2026) and real enterprise/standards-body backing (Linux Foundation governance from April 2026, Stripe support from Feb 2026, AWS/Bedrock AgentCore support), but **recent/weekly activity reportedly cooled sharply after a November (2025) peak** — so "adoption" is a mixed, not uniformly positive, picture.

### Cited Findings
- Chainalysis data cited by Crypto.news/Cointelegraph: x402-related transactions on Base went from near-zero in mid-2025 to **over 100 million transactions by Q1 2026**. — [crypto.news](https://crypto.news/coinbases-x402-has-processed-over-100-million-transactions-on-base/), [Cointelegraph](https://cointelegraph.com/news/agentic-payment-activity-surpasses-100m-transactions-on-base)
- Share of value from transactions over $1 rose from ~49% (early 2025) to ~95% (early 2026), suggesting a shift away from pure "micropayments" framing. — [crypto.news](https://crypto.news/coinbases-x402-has-processed-over-100-million-transactions-on-base/)
- PaymentsJournal reports that agentic-commerce traffic on the protocol "has yet to accelerate," and Dune Analytics data reportedly shows weekly transactions falling sharply through Q1 2026 after a peak (most likely November 2025, though the Cointelegraph source doesn't specify the year explicitly). — [PaymentsJournal](https://www.paymentsjournal.com/agentic-commerce-traffic-on-coinbases-protocol-has-yet-to-accelerate/)
- Governance/partner milestones per KuCoin's reporting: Stripe added support in **February 2026**; in **April 2026** the protocol moved to **Linux Foundation** governance with backing from Circle, Google, Microsoft, Stripe, and Visa; AWS added support via **Amazon Bedrock AgentCore Payments** (date not pinned precisely). — [KuCoin](https://www.kucoin.com/news/flash/coinbase-and-linux-foundation-launch-x402-a-native-http-crypto-payment-standard), [crypto.news](https://crypto.news/coinbases-x402-has-processed-over-100-million-transactions-on-base/)
- Coinbase added usage-based pricing for AI compute requests (replacing flat fees) in **April 2026**, per Cointelegraph. — [Cointelegraph](https://cointelegraph.com/news/coinbase-x402-rolls-out-usage-based-pricing-agentic-ai)

### Inferences
- The 100M-transaction figure is cumulative, not a measure of current/live activity — combined with the reported weekly decline, the overall picture by late 2026 looks like strong initial uptake followed by a cooling curve, even as institutional backing (Linux Foundation, Stripe, AWS) has broadened.

### Gaps
- No current (Q3/Q4 2026) weekly or daily transaction figure was found — only the cumulative 100M figure and a described Q1 2026 decline trend.
- Sources are entirely crypto trade press (Cointelegraph, crypto.news, KuCoin, PaymentsJournal); no primary Coinbase blog post or data dashboard was fetched directly in this pass.

---

## arXiv paper(s) on a "whisper attack" on AP2 and a "binding defense"

### Takeaway
A specific matching paper exists: **"Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2"** (arXiv:2609.11757), submitted **10 Sept 2026** by **Yedidel Louck, Amit Dvir, and Ariel Stulman**. It is a single-version **preprint only** — no peer-review venue or acceptance is indicated on the arXiv page. It builds on an earlier, separate paper that coined the "whisper" attack terminology.

### Cited Findings
- arXiv:2609.11757, "Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2" — authors Yedidel Louck, Amit Dvir, Ariel Stulman; category cs.CR; submitted 10 Sep 2026, 16:11:58 UTC; only one version (v1) exists; no journal/conference reference listed on the page, so it is a preprint with no indicated peer review. — [arxiv.org/abs/2609.11757](https://arxiv.org/abs/2609.11757)
- Content (per search-engine excerpt, not independently fetched in full): describes two attacks — one steering an agent into retrieving another user's payment credentials, another building a cryptographically valid cart that doesn't match what the user was shown — and proposes "A-VIP" (AP2 Verified-Intent Protection), which binds credential lookups to the requesting session and cart lines to the listing the user saw; introduces a 1,440-scenario benchmark "AP2-WhisperBench." — [EmergentMind summary](https://www.emergentmind.com/papers/2609.11757) (secondary summary of the arXiv paper; not independently verified against the full PDF)
- An earlier, separate paper — **"Whispers of Wealth: Red-Teaming Google's Agent Payments Protocol via Prompt Injection,"** arXiv:2601.22569 (Debi and Zhu), submitted/listed January 2026 — appears to have originated the "Whisper" attack naming (Branded Whisper via merchant product descriptions; Vault Whisper via user input during authentication) against a Gemini-2.5-Flash shopping agent built on Google's ADK. This is a **different, earlier paper** from the one proposing the "binding defense." — [arxiv.org/html/2601.22569](https://arxiv.org/html/2601.22569)
- A third, related paper, arXiv:2602.06345 (Feb 2026), proposes a zero-trust runtime verification framework for AP2 with context binding and consume-once mandate semantics, evaluated via simulation — also not peer-reviewed per available info, and not the specific "binding defense" paper named in the task (that is 2609.11757).

### Inferences
- The task's phrasing ("whisper attack" + "binding defense") most precisely matches arXiv:2609.11757, which is explicit about proposing a binding-style defense (A-VIP) against whisper-style attacks; the original "whisper" terminology traces to the separate, earlier arXiv:2601.22569 paper. Both are unreviewed preprints as of this research.

### Gaps
- Did not fetch the full PDF of arXiv:2609.11757 to verify the claimed "zero false positives" result firsthand — relayed via a secondary (EmergentMind) summary.
- No evidence found of either paper being accepted to a peer-reviewed venue (conference/journal) as of the research date.

---

## Overall cross-cutting notes for the report writer
- **Nothing in this space has reached Final/standardized status.** ERC-8004, ERC-8183, ERC-7710, and ERC-7715 are all still explicitly Draft/experimental as of the sources checked in November 2026.
- **"Deployed" has outpaced "Draft" status** for ERC-8004 (Identity/Reputation across ~25 chains) and, more narrowly, ERC-8183 (one Monad Mainnet deployment) — a stale "not yet deployed" claim from Sept-Nov 2025 would now be inaccurate for both, even though the EIPs themselves remain Draft.
- Figures on real agent activity (vs. placeholder registrations) for ERC-8004, and weekly/current x402 volume, both suggest a gap between headline deployment/transaction-count numbers and genuine day-to-day usage — worth flagging explicitly in any report that cites the bigger numbers.
- Several secondary sources (Spark.money on AP2/FIDO; the academic Sybil study on ERC-8004) could not be verified against primary sources in this pass and are explicitly flagged above as provisional/unverified.
