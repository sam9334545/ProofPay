# ProofPay: recording flow, step by step

This follows the **Guardian guide** (the robot helper inside the app), in the same order. Turn the Guardian on, press record, and follow the steps. Each step says **what to click**, **what to say**, and **why this feature is useful**.

**Before you start:** run the app with demo mode on, open it in a clean browser window, and do the whole flow once without recording. When the Guardian first asks, pick **"Guide me"**. If it is hidden, call it back with **"Ask the Guardian"**.

---

## Part A. Getting in (about 45 seconds)

### Step 0. Landing page
- **Click:** the **Get started** button (the Guardian points at it: "Start here").
- **Say:** "AI agents can now spend money. That is risky. ProofPay keeps them inside limits the owner signs."
- **Why use it:** one clear entrance, so nobody gets lost.

### Step 1. Log in
- **Click:** **Demo wallet** (the Guardian says: "Judging us? Click this one. No wallet or setup needed"). MetaMask works too.
- **Then:** choose **Owner**, type any organisation and your name, press **Continue**, then **Open dashboard**.
- **Say:** "No password. A wallet is the identity. The demo wallet needs no setup."
- **Why use it:** no password to steal or forget, and anyone can try it in one click.

---

## Part B. The dashboard flow (the Guardian numbers these 1 to 9)

### Step 1 of 9. Talk to the app (voice) — our highlight
- **Click:** the green **mic**, allow the microphone.
- **Say to the app:** "I need data cleaning done, your budget is 5000." Check what it understood, then say: "Yes, go ahead."
- **No microphone?** Click the same sentence under **Try saying**.
- **Say to the camera:** "I can just talk to it, in English or Hindi."
- **Why use it:** no forms. Fastest way to create an agent with a budget. Good for people who prefer speaking.

### Step 2 of 9. Hand the agent a whole job (hands-off)
- **Click:** in the agent card, the **Hands-off** box. Type the job and the spend, for example: `clean my customer data for 1000 rupees`.
- **The agent asks for your file.** Click **Upload a file** and pick a small CSV or TXT (up to 100 KB). Or click "Continue without a file".
- **Send to vendor (optional):** type your friend's vendor name, so the job always goes to that vendor. Leave it empty to let the agent choose.
- **Click:** **Assign to Agent**. It shows "Assigned. The agent is working on it", then a short log: got the job, attached the file, chose a vendor, money locked in escrow, waiting for the vendor.
- **Click** "How it was done: money and helpers" to show the budget split: the agent used 1000 of its 5000, gave a helper the full 1000 you named, and kept the rest of its budget safe.
- **Say:** "I only said what I need and how much to spend. The agent hired a helper by itself, gave it a small budget, picked the vendor and locked the money. The rest of my budget is untouched."
- **Why use it:** the owner does not manage helpers or search vendors. If a helper goes wrong, it can only lose its small share, never the whole budget.

#### Live vendor moment (your friend)
1. Your friend logs in as a **Vendor** and lists a data-cleaning service.
2. You assign the job with their vendor name in "Send to vendor".
3. In their vendor dashboard they open the new order: **The buyer's file for you**. They click **Download the file**, accept the order, and use **Deliver your work** to upload the cleaned file.
4. Back on your screen, open **Orders**: **The file your agent sent** and **What was delivered**. Read the result, check the automatic checks, then **Release** the payment (or reject it).
- **Say:** "The vendor received my file, did the work, and sent it back. I decide whether to pay."

> Demo vendors ([DEMO] CleanCo) deliver by themselves so the flow can be shown without a second person. A real vendor is never faked: the agent waits for their delivery.

### Step 3 of 9. Open the guided demo
- **Click:** the **guided demo** toggle (the Guardian: "Open the guided demo and I'll take you through it").
- **Say:** "Now the full journey, step by step."
- **Why use it:** one panel walks through everything, so you never wonder what to click next.

### Step 4 of 9. Create the demo agent and sign its limits
- **Click:** the one-click setup (creates a demo agent and two demo vendors). Then press **Sign** for Agent A, check the limits, sign.
- **Say:** "I set the budget, the category, the vendors and the expiry. I sign them once. The agent can never change them. Signing is free and moves no money."
- **Why use it:** this is the core safety idea. The limits belong to the owner, and the agent cannot widen them.

### Step 5 of 9. Give a helper a smaller budget
- **Click:** **Create helper**, then **Sign** its smaller budget.
- **Say:** "Agent A can hand part of its budget to a helper. A helper can only get the same or less, never more."
- **Why use it:** teams can split work among agents safely. Risk stays small, even many levels down.

### Step 6 of 9. Try a bad purchase (the key moment)
- **Click:** **Make the helper buy streaming** ("block" button).
- **Say:** "Streaming is not allowed for this agent. Watch." Pause one second on the **Guardian block** and read the reason out loud.
- **Optional:** click **Verify real EVM revert** to show the smart contract rejects it too.
- **Why use it:** this is the proof. A bug or a trick cannot make the agent overspend. The block is explained in plain words, and enforced twice (Guardian and contract).
- **Do not rush this step. Judges remember it.**

### Step 7 of 9. Revoke the helper
- **Click:** **Revoke** on the helper.
- **Say:** "If anything looks wrong, the owner stops the helper with one click."
- **Why use it:** an emergency stop. Pause, Resume and the kill switch work the same way.

### Step 8 of 9. A proper purchase, money held in escrow
- **Click:** **Propose** the data-cleaning purchase (inside the rules), then **Fund** to lock the money in escrow.
- **Say:** "This one is inside the limits, so it is approved. The money is locked in escrow. The vendor is not paid yet."
- **Why use it:** the vendor knows the money exists. The buyer knows it is not paid until the work arrives. Both sides are protected.

> **Say about payment (30 seconds, any time):** "The money is locked in escrow before the work starts, so the vendor knows it exists. It is paid out only after the work is delivered and checked. If the vendor never delivers, I am refunded. If I say nothing and the checks passed, the vendor is paid after 72 hours. If we disagree, the Negotiation Court can split it. The money in this demo is test money."

### Step 9a of 9. The vendor delivers, then release the payment
- **Click:** **Deliver** (the demo vendor submits the work), **Inspect** the delivery checks, then **Release**.
- **Say:** "The work arrived. The delivery is checked automatically. Then the payment is released and a GST invoice is ready."
- **Why use it:** vendors get paid on time. Payment-promise clock: if the owner stays silent and the checks pass, the vendor is paid automatically after the wait (72 hours by default).

### Step 9b of 9. Seal the record and open the public proof
- **Click:** **Seal the record** (makes the public proof link), then **Open public proof page** in a new tab. No login.
- **Say:** "Anyone can verify what happened. Every step is chained, so editing anything breaks the chain."
- **Why use it:** after a dispute, nobody can say "the log was changed". The proof stands on its own.

---

## Part C. Quick flash of extras (about 20 seconds, at the end)

Show each for two seconds with one line:

| Show | Say | Why use it |
|---|---|---|
| EN / हिन्दी switch | "Works in English and Hindi, with rupee formatting." | Made for India |
| API / MCP key on an agent | "Outside agents can buy through the same safe rails." | Other AI agents can plug in |
| Reputation, Time Machine | "Vendor track record, and a replay of the past." | Trust and review |
| Pause / Resume | "Stop and restart the agent at any time." | Control |

---

## Order at a glance

1. Landing: **Get started**
2. **Log in** (demo wallet, Owner)
3. **Voice**: talk to the app
4. **Hands-off job**: type the job and spend, upload the file, Assign, open the small log
5. **Open guided demo**
6. **Sign** Agent A's limits
7. **Helper** with smaller limits
8. **Bad purchase blocked** (key moment)
9. **Revoke** the helper
10. **Proper purchase**, money in escrow
11. **Deliver and release**
12. **Public proof link**
13. Quick flash of extras, then end

**Closing line:** "Agents spend. Owners stay in control. Everything is provable."

---

## Recording tips

- Window 1440×900, zoom 100%, notifications off, other tabs closed.
- Record each step as a separate clip, then join them.
- Move the cursor slowly. Pause one second after every result.
- One idea per sentence. Speak slowly.
- Mac screen recorder: **Cmd + Shift + 5**.
- Target 4 to 5 minutes. Add the video link to the README under "Demo Video".
- Button names above come from the Guardian's own messages. If a label looks slightly different on screen, say what you see. The order stays the same.

## Say it honestly if asked

The money is test money on a public test network, the contracts are not audited, helper delegation limits live off-chain in app/Black Box records, and the GST invoice is illustrative. Do not say "real money", "production ready" or "audited". For binary video/image files, owners share a reference link and brief rather than raw binary uploads.
