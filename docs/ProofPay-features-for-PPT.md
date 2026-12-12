# ProofPay: material for the presentation

Code Relay 5.0 · Web3 track · Sub-track 02: Autonomous Agent Payments

## One line

ProofPay lets AI agents spend money, but only within limits their owner has signed.

## The problem

- AI agents are starting to buy things, and a prompt injection or a bug can make them overspend.
- Small Indian vendors often wait a long time to get paid.
- Logs held by one company can be edited, so after a dispute nobody can prove what was allowed.

## Our solution, in four steps

1. **Sign:** the owner creates an agent and signs its limits with a wallet: budget, category, per-purchase cap, allowed vendors and expiry.
2. **Check:** a deterministic rule engine, the **Guardian**, checks every purchase.
3. **Hold:** money waits in escrow until the delivery is checked.
4. **Prove:** every step goes into a tamper-evident, hash-chained record that anyone can verify.

## Main features

| Feature | What it does |
|---|---|
| Signed spending limits (EIP-712) | An agent cannot widen its own limits |
| Helper agents | Equal or tighter limits than the parent, shown as a tree and a map |
| Guardian blocks | Plain-words reason, backed by smart-contract rules |
| Kill switch, pause, revoke | The owner can stop spending at once |
| Escrow | Delivery checks, disputes, Negotiation Court for split payments |
| Voice assistant | Understands English and Hindi requests |
| Agent negotiation and spend review | Helps the owner decide on price and spending |
| Reputation and Time Machine | Vendor track record and replay of past activity |
| Public receipt link | Anyone can verify an order without logging in |

## Built for India

- **Payment-promise clock:** if the owner stays silent after a delivery and the delivery checks pass, the vendor is paid automatically (72 hours by default, never more than 15 days).
- **Rupee display** with lakh and crore commas (₹1,18,000).
- **English / हिन्दी** toggle on the main screens.
- **GST:** GSTIN format and check-digit validation, CGST+SGST or IGST split, printable invoice.

## Technology

- Next.js and React, PostgreSQL
- Solidity contracts on Base Sepolia
- Wallet login (no passwords), with a demo wallet so judges can try it without MetaMask
- Gnani for voice; OpenAI optional and advisory only

## Contracts on Base Sepolia

| Contract | Address |
|---|---|
| DemoUSD (test token) | `0x65d3ef31ed0d1ebafeb43758fce23e904e10db10` |
| AgentRegistry | `0x5739364508c6412b46b68d237cb26f2c96c8989c` |
| MissionRegistry | `0xd4b08cd65500757b43ce6bb613ed36e73f72ee6f` |
| ProofPayEscrow | `0xf498eb93dad4ff8a376b050ca7c0b912a7022202` |
| AnchorLog | `0x0824924abf25cc9e7eedf17e7429e7f9cb5ff898` |
| ReputationRegistry | `0x8dda5c0de8407343e66033bb308e5698e87057e2` |

## Strong points to say to judges

- AI can only make a decision stricter, never looser.
- The limits are enforced twice: by the Guardian and by the smart contracts.
- Anyone can check a receipt independently.
- Automated tests pass: 172 application tests and 15 contract tests.

## Suggested slide order

1. Title and one line
2. Problem
3. Solution in four steps
4. Live demo: sign, block a bad purchase, deliver, pay
5. Built for India
6. Architecture and contracts
7. What is real and what is simulated
8. Next steps

## What is real and what is simulated (do not overclaim)

**Real:** wallet signatures, Guardian rules, contract code on a public test network, the hash-chained record.

**Simulated or limited:**

- The money is simulated (DemoINR) and has no real value.
- The GST invoice is illustrative, not a tax invoice. GSTINs are not checked with the government portal.
- The contracts are not audited.
- The anomaly detector ("Immune System") is simulated.
- The voice assistant replies in English only.
- The newly deployed contracts have not yet been tested through the live app. Check this before saying on-chain payments work live.

## Next steps (for the last slide)

- Contract security fixes and an audit
- Hindi voice replies
- A real payment rail such as UPI, with a licensed partner
