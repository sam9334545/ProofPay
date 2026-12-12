# ProofPay: where we are and what to do next

For the teammate who continues from here. Read this first, then `docs/ProofPay-Recording-Flow.md` (how to demo) and `docs/AGENT-API.md`.

Everything below is on the `dev` branch. Pull it with `git checkout dev && git pull origin dev`. Nothing has been merged into `main` since PR #6.

---

## 1. What works today (tested)

Checked on the merged code: type check clean, lint clean, **200 unit tests** and **all 6 end-to-end suites** pass (`npm test`, then `npm run build` and `OPENAI_API_KEY= python3 tests/run_e2e.py`). Run the e2e suites with `OPENAI_API_KEY` empty: with a real key the AI scope check asks for confirmation on the tests' vague tasks and three suites fail for that reason only.

| Area | State |
|---|---|
| Sign in with demo wallet, owner and vendor roles | Works |
| Signed spending limits, helpers, Guardian blocks, revoke, kill switch | Works |
| Escrow: fund, accept, deliver, release, dispute, Negotiation Court | Works |
| Voice assistant (English and Hindi), no repeated follow-up question, autonomous by default | Works (not tested by voice by me) |
| Your friend's agent API, SDK, MCP server, seller API | Works (e2e) |
| **Hands-off job** (new): one sentence with a spend, agent hires its own helpers, shares the money, picks a vendor, sends the owner's file, waits for the vendor | Works (e2e) |
| **File hand-over** (new): text file up to 100 KB goes to the vendor with the order; the vendor delivers a file back | Works (e2e) |
| Guardian guide: look-around pause with Continue, field-by-field sign-in, remembers its place | Built, **never seen on screen** |

**Not checked by a person in a browser:** the Guardian steps, the new Hands-off panel, the vendor's "buyer's file" box. Do one full run by eye before recording.

## 2. How the hands-off job works

Code: `web/lib/agent-orchestrator.ts`, route `POST /api/market/agents/[id]/job`, screen `web/components/dashboard/agent-job.tsx`.

1. The owner types the job and the spend: `clean my customer data for 1000 rupees`.
2. `parseJobBudget` takes the amount out. `splitJob` splits "a and b, then c" into at most 3 parts.
3. If the job sounds like it needs a file (`jobNeedsFile`) and none was uploaded, the agent **asks for it** and nothing else happens.
4. `delegateHelper` (in `web/lib/market-ops.ts`) lets the signed parent agent hire a helper by itself. The helper's limits are signed by the **parent agent's own wallet** (which the owner registered), they can only be smaller than the parent's, and the Guardian still checks every helper purchase. The helper's limits are not on the blockchain contract, only in the app and its record.
5. Each helper runs your friend's `executeAutonomousAgentRun` to discover, negotiate, pass the Guardian and fund the escrow. The owner can pin a vendor ("Send to vendor") so the job always goes to a chosen vendor.
6. The owner's file is attached to the order (`Order.input`, visible only to the owner and that vendor).
7. [DEMO] vendors deliver by themselves (only when `DEMO_MODE=1`). A real vendor is never faked: the agent waits, the vendor uploads the result, the owner reads it in Orders and releases the payment.

## 3. How the agent picks a vendor when there are thousands

It never talks to all of them:

1. Filter: active listings, not the owner's own, optionally one pinned vendor.
2. Keyword search of the job against title, description, vendor name and category (`web/lib/search.ts`), ranked by trust score (paid jobs, acceptance rate, reply speed) and then match quality.
3. Rule check: budget left, category, per-purchase cap, price limit.
4. **Only the top 8** go to the AI model (when `OPENAI_API_KEY` is set), with each vendor's track record. It picks one or none. Without a key, it takes the first eligible one.

**Weak spots to improve (good tasks for you):**
- Matching is by keywords, not meaning. Add embeddings or a synonym list.
- The runner sorts by trust **first**, so a trusted vendor with a loose match can beat a perfect match. Change the runner's search to relevance first, then trust.
- New vendors with no history always rank last. Give new vendors a small boost.
- Everything is scanned in memory. For tens of thousands of listings use a database index.

## 4. Next big task: jobs that are not only files

Today the only thing the agent asks for is a file, and only when the job text contains words like file, csv, data, dataset, document. It should ask **only for what the job needs**, and different jobs need different things:

| Job type | What the agent should ask for | Built? |
|---|---|---|
| Data cleaning, conversion, review of a file | The file (text, up to 100 KB) | Yes |
| Writing, summary, translation, research | Nothing, or a short brief | Partly: no file is requested if the words do not match, and the vendor returns text |
| Video, design, audio, images | A **link** (Drive, YouTube, etc.) and a short brief, because we only move text | No |
| Anything with questions | A short form or a back-and-forth with the vendor | No |

Suggested work:
1. Replace `jobNeedsFile` with a small classifier (rules first, optional OpenAI) that returns what is needed: `file`, `link`, `details`, or `nothing`. Keep the response shape `{ needsFile: true, ask }` or extend it to `{ needs: [...], ask }` and update `agent-job.tsx`.
2. Add `links` and `brief` to `Order.input` (`web/lib/market.ts`, `OrderInput`) and show them in `components/order-input-file.tsx`.
3. Add a per-order **chat** between buyer and vendor (a `messages` list on the order, with each message written to the hash-chained event record). Not built.
4. Real file transfer for binary files (video, images) needs object storage (for example Vercel Blob) instead of putting text in the database.

## 5. Demo, in one minute

Full steps with what to say: `docs/ProofPay-Recording-Flow.md` (step 2, Hands-off). Short version:

1. Sign in with the demo wallet, as Owner. Create an agent by voice ("I need data cleaning done, your budget is 5000") and sign its limits.
2. A second browser profile: sign in as **Vendor**, create a data-cleaning listing (category: Data processing, price under the job amount).
3. Owner: in the **Hands-off** box type `clean my customer data for 1000 rupees`, upload `docs/demo/customers-messy-sample.csv`, put the vendor's name in **Send to vendor**, press **Assign**. Open "How it was done".
4. Vendor: open the order, **Download the file**, accept, upload the cleaned file in **Deliver your work**.
5. Owner: Orders, read the result, release the payment. Open the public proof link.

To demo alone with no second person, click the demo setup so the [DEMO] vendors exist; they deliver by themselves. (That setup also creates "Agent A".)

## 6. Things to know

- **Same wallet, both roles.** The browser demo wallet is one key per browser. An agent never buys from its owner's own listings, so use a second browser profile or a second wallet for the vendor.
- **Local data** is kept on disk in `web/.data/pg` (PGlite). To start fresh, stop the server and move that folder aside.
- **Live site** needs `DEMO_MODE=1` and `OPENAI_API_KEY` to match the demo; the relayer wallet needs test ETH for on-chain steps.
- **Honest wording** for judges: test money on a public test network, contracts not audited, GST invoice illustrative, helper limits are not on-chain.
- **Disk:** if your laptop disk is full, point Claude Code's temp folder at another drive: `CLAUDE_CODE_TMPDIR=/path/on/ssd`.

---

## 7. How payment works (explain it like this)

Money is locked **before** the work and paid out **after** the work is delivered and checked.

1. **Propose:** the agent proposes a purchase. The Guardian checks it against the signed limits (budget, category, per-purchase cap, vendors). If it fails: blocked, no money moves.
2. **Fund (before the work):** the money is locked in escrow. An autonomous agent does this itself when the Guardian approves. In "ask me first" mode, or when the Guardian wants a review, the owner confirms.
3. **Accept:** the vendor sees the order with the money already locked. If they decline or do not answer in time: full refund.
4. **Deliver:** the vendor uploads the work. The app runs automatic checks (format, minimum length, size) and records the file's SHA-256 fingerprint.
5. **Release (after the work):** the owner clicks **Release**, or the **payment-promise clock** pays the vendor automatically if the checks passed and the owner stayed silent (72 hours by default, never more than 15 days). Through the agent API the agent itself releases when the checks pass, or sends the order to dispute when they fail.
6. **Problems:** reject once for a redo, or open a dispute. Negotiation Court can split the payment. No delivery in time: refund. Failed checks: the money stays held until the owner or the Court decides.
7. **Record:** every step goes into the hash-chained record behind the public proof link.

**Real vs simulated:** balances, escrow and payouts are tracked inside the app in simulated DemoINR. The escrow contracts are deployed on Base Sepolia, but **on-chain payment through the live app has not been tested**; do not claim it works live until someone has done it. A real rail (UPI) needs a licensed partner.

In the hands-off job: the agent funds the escrow itself, the vendor delivers, then the owner releases (or the 72-hour promise pays). Only the labelled [DEMO] vendors are paid by the agent automatically, so the demo can run alone.

## 8. "How do we know the vendor is not a scammer?"

What protects the buyer today, in layers (none is perfect):

- **Escrow:** a scammer is not paid until work arrives.
- **Automatic delivery checks** and a file fingerprint. If the checks fail, the money stays held.
- **Owner review** before release, one redo, then dispute and Negotiation Court (split or refund).
- **Vendor reputation** (jobs paid, acceptance rate, reply speed) and the Guardian's vendor allow-list.
- **The signed limits** cap how much any one bad purchase can cost, and helpers get only a small share.

**The honest weak spot is quality.** The checks prove the file has the right shape, not that the cleaning is good. A vendor could return a junk file that passes. Things to build, most useful first:

1. **Quality checks against the input file** (for data-cleaning style jobs). Compare the delivery with `Order.input`:
   - it must not be identical to the input (catches "send it back unchanged"),
   - same columns as the input,
   - no duplicate rows left, row count not larger than the input,
   - every email valid, no blank required fields, trimmed spaces and consistent casing,
   - the checks and their results are shown to the owner in plain words.
   Add them next to `checkDeliverable` in `web/lib/market.ts`, with unit tests; show them in `orders-panel.tsx`.
2. **Start small with new vendors:** cap the first orders from a vendor with no history (for example, a low per-order limit), and raise it after verified deliveries.
3. **Milestone payments for bigger jobs:** release part of the money on a first sample, the rest on the final delivery.
4. **Optional AI quality review** of the delivery (advisory only: it may hold a release, never approve one).
5. **Vendor identity and a bond:** a vendor deposit that is lost on a lost dispute.

Trust principle to keep: **AI may make a decision stricter, never looser.** Keep every new check in that spirit.

## 9. Order of work for you (suggested)

1. Run the app once end to end by eye (Section 5) and fix what you see. Record the demo video.
2. Vendor selection: relevance first, then trust; new-vendor boost; synonyms or embeddings (Section 3).
3. Quality checks against the input file (Section 8, item 1).
4. Jobs that are not only files: `file`, `link`, `details`, or `nothing` (Section 4).
5. Per-order buyer and vendor chat (Section 4, item 3).
6. Test one real on-chain escrow on Base Sepolia through the app (needs test ETH in the relayer wallet).
