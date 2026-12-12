# Plan: one guided walkthrough that shows everything

Goal: the person recording only clicks what the Guardian points at. Every step that happens in the background becomes visible on screen.

Status: **plan only, nothing below is built yet** unless marked "exists".

## Setup for recording

- Computer 1: **Buyer**. Computer 2: **Vendor**. Both use one server.
- Login with ID and password (new). The one-click demo wallet for judges stays as it is.
- Two computers need one address both can open, over HTTPS so signing works. Options:
  1. a temporary Cloudflare tunnel to the local server (already allowed in `next.config.ts`; it makes the app reachable from the internet while it runs, so it needs the owner's OK), or
  2. the live site, after `dev` is merged into `main`.
- "Start fresh" button for demo data, so every take begins the same.

## Demo data

- 100 data-cleaning vendors, all labelled **[DEMO]**: different prices, delivery times, track records and lowest acceptable prices. A few are deliberately bad (too expensive, too slow, poor record) so the filtering is visible.
- One real vendor account for Computer 2, built to make the top 3, so the job can be sent to it.

## The walkthrough

Each chapter: the Guardian points, says one or two plain sentences, and waits for a click.

| # | Chapter | On screen | Guardian explains (the advantage) | State |
|---|---|---|---|---|
| 1 | Log in | Buyer ID and password | No crypto knowledge needed | New |
| 2 | Give the job | "Clean my customer data", budget 5000 | One sentence is enough | Exists |
| 3 | Questions | Only what is missing: the file, the deadline | It asks only when needed | Partly (file only) |
| 4 | Sign the limits | Limits card, sign button | The agent can never go past these | Exists |
| 5 | Search | Counter: 100 vendors, then filtered out with reasons, then 3 left | You do not have to compare 100 sellers | New view |
| 6 | Negotiate | Three columns, one per vendor, offers appearing round by round | It bargains for you, within your ceiling | Engine exists (`lib/negotiate.ts`), live view new |
| 7 | Choose | Winner and the reason; the other two and why not | Decisions are explained | Partly |
| 8 | Guardian check | Each rule ticking: budget, category, cap, vendor | Rules decide, not the AI | Exists, needs animation |
| 9 | Money locked | Escrow box fills | Vendor knows the money is there; you keep control | Exists, needs view |
| 10 | Record and hash | A card per event: what happened, its fingerprint, the previous fingerprint | Explained below | Exists, needs view |
| 11 | Chain | Transaction link on Base Sepolia, or "not on chain yet" | Anyone can check it | Exists if the relayer is funded; test first |
| 12 | Vendor side | Computer 2: the order arrives, download the file, accept, upload | The seller is protected too | Exists, needs live refresh and guide |
| 13 | Result | Buyer: checks pass, before and after preview | You see what you paid for | Checks exist, preview new |
| 14 | Release | Release button; the 72-hour promise | Sellers are never left unpaid | Exists |
| 15 | Proof | Public receipt, tamper test | Nobody can quietly edit history | Exists |
| 16 | Stop switch | Revoke the agent, show a blocked purchase | You can stop it at any moment | Exists |
| 17 | Summary | One card: time taken, money saved by bargaining, rules checked | Why ProofPay | New |

**Hashing, in the Guardian's words:** "Every step gets a fingerprint made from what happened plus the fingerprint before it. Change one old letter and every fingerprint after it stops matching."

## Keep it honest

- Negotiation is between software agents following a fixed strategy. Do not call it an AI chat.
- The 100 vendors are demo data and stay labelled.
- The live view shows real events from the run, only slowed enough to read. No scripted fakes.
- Money is test money. Say "on chain" only when a transaction link is shown.
- The delivery checks prove the file's shape, not that the work is good.

## Screen design (keep it clean)

One wide "Mission live" panel: a progress rail on the left (the chapters), one stage in the middle that changes per chapter, and the money and limits always visible on the right. One thing moves at a time. Details open on click.

## Build order

1. Demo data (100 vendors) and start-fresh.
2. Event list from the hands-off job (searched, rejected with reason, shortlisted, each offer, chosen, checks, escrow, hash, anchor).
3. "Mission live" panel that plays those events; negotiation columns.
4. Guardian chapters pointing at the panel.
5. ID and password login (password hashed with scrypt, attempts rate limited; the account's wallet key encrypted with the password so it works on both computers).
6. Vendor live refresh and vendor-side guide; before and after preview.
7. Full rehearsal on two computers by eye, then update the recording guide.

If time runs short, do 1 to 4: they give the video its visible action. Two browser profiles on one computer can stand in for two computers, with no new login.
