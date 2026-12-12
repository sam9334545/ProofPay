# ProofPay: simple guide (read this first)

For the whole team. Short on purpose. Part 1 explains the app, Part 2 connects all the features, Part 3 shows how to record the video.

---

## Part 1. What is the app?

**ProofPay lets an AI agent spend money for you, but only inside limits you signed. Every step leaves a receipt that nobody can fake.**

Think of it like giving a staff member a company card:

- You decide the limit (for example ₹5,000, only for "data cleaning").
- The card refuses anything outside the limit.
- The money is held until the work is delivered.
- Every step is written in a record that cannot be changed quietly.

**Why people need it:** AI agents are starting to buy things. A bug or a trick can make them overspend. Small vendors also wait too long to get paid. ProofPay fixes both.

---

## Part 2. All the features, in one connected order

The features are not separate. They are **one purchase, told in 8 steps**. Always explain them in this order.

| Step | In simple words | Features that belong here |
|---|---|---|
| **1. Log in** | Prove who you are. No password. | Wallet login, Demo wallet (one click), English / हिन्दी switch |
| **2. Set limits** | You sign the rules once: budget, per-purchase cap, category, vendors, expiry. The agent can never change them. | Signed spending limits, Helper agents (a helper gets equal or tighter limits), Guardian guide (the tour for new visitors) |
| **3. Give the job** | Tell the agent what you need. It picks a vendor that fits and shows why. | **Hands-off job** (type the job and the spend, upload your file, press Assign; the agent hires its own helpers and sends the file to the vendor), Let it shop (evidence table), Voice assistant (English and Hindi), API / SDK / MCP for outside agents, Run autonomously |
| **4. Guard** | Every purchase is checked against your limits. A bad one is blocked, with a reason in plain words. | **Guardian** (rule engine), smart-contract check ("Verify real EVM revert") |
| **5. Hold** | Money waits in escrow. The vendor is not paid yet. | Escrow, Negotiation (price talk) |
| **6. Deliver** | The vendor delivers. The delivery is checked. | Delivery checks, Disputes, Negotiation Court (split payment) |
| **7. Pay** | You approve, or the payment promise pays after the wait. | Release, Payment-promise clock (72 hours), GST invoice, rupee display |
| **8. Prove** | Anyone can open a link and verify what happened, with no login. | Public receipt link, Hash-chained record, Time Machine (replay), Reputation (vendor track record) |

**Safety buttons that work at any step:** Pause, Resume, Revoke and the Kill switch. The owner can stop the agent immediately.

### How to say it in one breath

"You **sign** the limits, the agent **shops**, the Guardian **checks**, escrow **holds**, the vendor **delivers**, you **pay**, and anyone can **prove** it."

---

## Part 3. How to record the video (3 to 4 minutes)

### Before you press record (10 minutes)

1. Start the app and sign in once. Check that demo vendors and listings are visible. If the page is empty, demo mode is off.
2. Use a clean browser window, 1440×900, zoom 100%. Close other tabs. Turn off notifications.
3. **Do the full flow once without recording**, so every click is familiar.
4. Have a second tab ready for the receipt link.

### The shot list (one shot = one step, record each shot separately)

| Shot | What to show | What to say (simple) | About |
|---|---|---|---|
| 1 | Landing page | "AI agents can now spend money. That is risky. ProofPay makes it safe." | 15 s |
| 2 | Click **Get started** and log in with the demo wallet | "No password. A wallet is your identity." | 15 s |
| 3 | Create an agent, **sign the limits** | "I set the limits once. The agent cannot change them." | 30 s |
| 4 | In **Hands-off**, type "clean my customer data for 1000 rupees", upload a small file, press **Assign**, open the small log and then "How it was done" | "I only say what I need and what to spend. The agent hires a helper, gives it a small budget, picks the vendor and sends my file. The rest of my money stays safe." | 50 s |
| 5 | Try a **bad purchase**, show the **Guardian block** and its reason | "This is outside my limits. Blocked, with a reason. The smart contract rejects it too." | 30 s |
| 6 | Open the **escrow order**, show the delivery and checks | "The money is held. The vendor delivers. We check the delivery." | 30 s |
| 7 | **Approve and release**, show the GST invoice | "I approve. The vendor is paid. The invoice is ready." | 20 s |
| 8 | Open the **receipt link** in the second tab, no login | "Anyone can verify this. Nothing can be edited quietly." | 20 s |
| 9 | Quick flash: Voice, Hindi switch, Pause/Revoke, API key | "Voice and Hindi for ease. One click stops the agent. Outside agents connect with one key." | 20 s |
| 10 | End card | "Agents spend. Owners stay in control. Everything is provable." | 10 s |

Total is about 4 minutes. **Shot 5 (the block) is the one judges remember. Do not rush it.**

### Recording tips

- **Slow cursor.** Pause one second after each result so people can read it.
- **One idea per sentence.** Speak slowly.
- **Record short pieces** and join them. Redoing 20 seconds is easier than redoing 4 minutes.
- **Use a screen recorder** such as the Mac built-in one (press Cmd + Shift + 5).
- **After recording,** put the video link in the README under "Demo Video".

### Do not say these (they are not true yet)

- "Production ready", "real money", "audited". The money is test money on a test network.
- That the agent and vendor can chat or exchange files. That is not built yet.

If a judge asks, answer honestly: the money is test money, the contracts are not audited, and the GST invoice is illustrative.

---

## Quick checklist

- [ ] App running, demo data visible
- [ ] Practised the full flow once
- [ ] Bad purchase shows the Guardian block
- [ ] Receipt link opens without login
- [ ] Video recorded, link added to the README

More detail: `docs/ProofPay-Story-and-Demo-Flow.md` (judge Q&A, longer script), `docs/ProofPay-features-for-PPT.md` (slide material).
