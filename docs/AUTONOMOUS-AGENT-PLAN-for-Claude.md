# ProofPay: making the agent truly autonomous (plan for review)

Read this top to bottom, check it against the code, then tell the team what you think. Nothing here is decided yet. Do not put private keys or secrets in anything you write back.

## 1. Why this came up

A senior at a college saw the app and said the biggest gap was this:

> There's no autonomous agent making purchases. `POST /api/market/orders` requires an owner login, so a human clicks "propose" in the UI. There's no SDK, MCP server or API for an outside agent framework to call. A judge asking "show me the agent deciding to buy" won't get a good answer.

That was true. Part of it is now fixed (section 2).

## 2. What exists today (on the `dev` branch)

Buying flow, in words: the owner signs spending limits for an agent. The agent proposes an order. The **Guardian** (rule engine, not AI) checks it against the signed limits. The owner locks the money in escrow, the vendor delivers, the owner reviews and releases payment. Every step goes into a hash-chained record.

Added recently:

| Piece | Where | What it does |
| --- | --- | --- |
| "Let it shop" button | `web/components/dashboard/agent-tree.tsx`, route `web/app/api/market/agents/[id]/shop/route.ts` | The agent browses the marketplace itself, picks one listing for a job the owner types, explains why, and proposes the order. Guardian checks it. |
| Decision logic | `web/lib/agent-brain.ts` | Ranks listings by fit to the job, price against free budget, speed, vendor track record. An OpenAI model chooses among the shortlist when `OPENAI_API_KEY` is set. Plain rules otherwise. |
| Evidence table | `web/components/dashboard/agent-decision.tsx` | Shows what the agent compared, so the choice is not random. |
| Outside agent API | `web/app/api/agent/v1/{me,services,orders}`, `web/lib/agent-api.ts`, key route `.../agents/[id]/key` | Owner mints a per-agent key. Any HTTP program can list services and propose orders as that one agent. Cannot lock/release money. |
| Example client | `web/examples/agent-buyer.mjs`, `docs/AGENT-API.md` | Working script. |
| Guardian tour | `web/lib/guide.ts`, `web/components/guardian-guide.tsx` | First-visit guide robot that walks a judge through the app. |

All of it is covered by tests (`cd web && NODE_OPTIONS=--experimental-strip-types npm test`).

## 3. What is still NOT autonomous or complete

1. **The owner still clicks to lock the money.** The agent proposes; a human funds escrow.
2. **No real file exchange.** "Dataset share" (`web/lib/advanced-features.ts`, `createDatasetShare`) only stores a record: title, allowed fields, SHA-256 fingerprint, size, active/revoked. The vendor never receives a file.
3. **Delivery is text only, max 200 KB.** The vendor's "submit" step (`web/lib/market-ops.ts`, case `"submit"`, `MAX_DELIVERABLE_CHARS`) stores the text inside the order. CSV works. Excel, images, video, PDFs do not.
4. **No buyer-vendor chat.** The only conversation is the price negotiation (`web/lib/negotiate.ts`).
5. **No MCP server or packaged SDK.** Only the HTTP API and the example script.
6. **Demo data.** Vendors and listings are seeded by `DEMO_MODE=1`. Money is simulated DemoINR on Base Sepolia testnet. Without demo mode the marketplace is empty until real vendors sign up.

## 4. What we want (the owner's words, tidied)

- The owner says what they need and the budget ("clean my sales data, 5000", or video editing, translation, design: any service, not just data cleaning).
- The agent finds a suitable vendor itself, not at random, and proposes.
- As much as possible happens automatically after that.
- **One human checkpoint**: after the vendor delivers, before the final payment. A person checks the work and releases the money.
- The buyer and vendor can talk (chat) and exchange files for the job.

## 5. Proposed design

**A. Agent locks escrow itself (small).** After the Guardian approves a proposal, the agent funds escrow automatically, inside the signed limits. Add a per-agent switch so an owner can choose "ask me first" (`mode: "ask_owner"` already exists in `web/lib/agents.ts`) or "go ahead". Payment *release* stays human-only. Look at the order actions in `web/lib/market-ops.ts` (fund / accept / submit / release) and the Guardian in `web/lib/market.ts`.

**B. Real file attach and delivery (medium to large).** Each order gets an attachments list. Buyer uploads input files, vendor downloads them. Vendor uploads the result, buyer downloads. Store a SHA-256 of every file in the order's event chain (keep the existing proof story). Open question: where to keep the bytes (section 6).

**C. Per-order chat (medium).** Messages between buyer and vendor on an order, recorded with timestamps. Decide whether messages go into the hash chain or only the file fingerprints do.

**D. MCP server (small, optional).** A thin wrapper over the three `/api/agent/v1` calls so MCP-capable agents can use ProofPay directly.

Suggested order: A, then B, then C, then D.

## 6. Decisions to make together

1. **File storage:** Vercel Blob (private), a Postgres bytea column, or S3-compatible storage? The project must stay on PostgreSQL for data (no Supabase). Blob is simplest on Vercel but check size limits and cost.
2. **Size limit** per file for the demo (suggest 10-25 MB).
3. **Chat in the hash chain?** Full messages (heavy, private) or only message count and file hashes.
4. **Auto-fund default:** on or off for new agents?
5. **Scope for the hackathon:** A and B and C, or A plus a polished demo of what exists?

## 7. Rules for this project (from `CLAUDE.md`)

- Do not integrate Supabase. Use a simple, secure login.
- Use `GNANI_API_KEY` only for voice features.
- Use PostgreSQL as the database.
- Keep the judge "direct login" (demo wallet) path working. A judge may have no wallet.
- Work on the `dev` branch.

## 8. What to send back

Tell the owner: (1) does section 3 match what you see in the code, (2) your answers to section 6, (3) anything risky you notice in section 5, especially around who can release money and where uploaded files live.
