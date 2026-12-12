# ProofPay: the story, the flow, and how to show it

*Plain-language guide for the team, for recording the video, and for explaining ProofPay to a judge or instructor.*

---

## 1. One sentence

> **ProofPay lets an AI agent spend money for you, but only inside limits you signed, and every step leaves a receipt nobody can fake.**

If you remember only this, you can explain the whole project.

---

## 2. The one story that connects every feature

We have many features. They feel scattered because we explain them as a list. Explain them as **one story**, in the order a real purchase happens:

| # | Moment | What happens | Feature that does it |
|---|---|---|---|
| 1 | **Trust** | You log in with a wallet. No password. | Wallet login / Demo wallet |
| 2 | **Limits** | You sign the rules: how much, what kind, which vendors, until when. | Signed spending limits |
| 3 | **Decide** | The agent picks a fitting vendor for your job. | Let it shop, API / SDK / MCP |
| 4 | **Guard** | Every purchase is checked against your rules. A bad one is blocked, with a reason. | Guardian |
| 5 | **Hold** | Money waits in escrow. The vendor is not paid yet. | Escrow |
| 6 | **Deliver** | The vendor delivers. The delivery is checked. | Delivery checks, disputes |
| 7 | **Pay** | You approve, or the payment promise pays after the wait. | Release, GST invoice |
| 8 | **Prove** | Anyone can open a link and verify what happened. | Hash-chained receipt |

**Everything else is a helper to one of these eight moments.** Voice, Hindi, helper agents, kill switch, reputation and Time Machine all attach to this one story. Never show them as a separate list.

### How the extra features attach

- **Voice assistant (English / Hindi)**: a faster way to do moment 3 ("buy me data cleaning under ₹5,000").
- **Helper agents**: moment 2 for teams. A helper can only get equal or tighter limits than its parent.
- **Kill switch, pause, revoke**: the safety button for moments 3 to 5.
- **Negotiation and Negotiation Court**: price talk and split payments at moments 5 to 7.
- **Reputation**: helps the agent choose well at moment 3.
- **Time Machine**: replay of moment 8, so you can see the past.
- **Guardian guide (the walkthrough)**: the tour that teaches moments 1 to 8 to a first-time visitor.

---

## 3. Why use it, how to use it, why it is easy

### Why use it

- **AI agents are starting to buy things.** A bug or a trick (prompt injection) can make them overspend. ProofPay makes that impossible by design.
- **Small vendors wait long to be paid.** Escrow plus the payment-promise clock pays them on time.
- **Logs kept by one company can be edited.** Our receipts are hash-chained, so editing anything breaks the chain and everyone can see it.

### How to use it (4 steps for a new user)

1. **Sign in** (demo wallet, one click).
2. **Create an agent** and sign its limits.
3. **Tell it the job** ("Let it shop") or connect an outside agent with its key.
4. **Approve the delivery.** Open the receipt link to prove it.

### Why it is easy

- No password and no crypto knowledge needed to try it. The demo wallet works in the browser.
- You do not write rules in code. You fill in plain fields: budget, per-purchase cap, category, vendors, expiry.
- The Guardian explains every block **in plain words**, not an error code.
- A guided tour (the Guardian guide) walks a new visitor through the product, and can be skipped.
- Works in English and Hindi, with rupee formatting (₹1,18,000).
- Outside agents connect with one key, over a normal REST API, a small SDK, or an MCP server.

---

## 4. The demo: 4 minutes, one flow

Do it in this order every time. Practice it twice before recording.

| Time | Do | Say (simple words) |
|---|---|---|
| 0:00 | Open the landing page | "AI agents can now spend money. That is risky. ProofPay makes it safe." |
| 0:20 | Click **Get started**, choose **Direct login** (demo wallet) | "No password. A wallet is the identity." |
| 0:35 | Create an agent, **sign the limits** | "I decide the limits once. The agent cannot change them." |
| 1:10 | Type the job in **Let it shop** and run it | "I just say what I need. The agent picks a vendor that fits and shows why." |
| 1:40 | Show the **evidence table** | "It compares vendors on price, time and match. Not random." |
| 2:00 | Try a **bad purchase** (wrong category or over budget) | "Now watch what happens when the agent tries something outside my limits." |
| 2:15 | Show the **Guardian block** and the reason | "Blocked, with a reason in plain words. Our smart contract also rejects it." |
| 2:35 | Open the escrow order, show the **delivery** | "The money is held. The vendor delivers. We check the delivery." |
| 3:05 | **Approve** and release | "I approve, the vendor is paid, and a GST invoice is ready." |
| 3:25 | Open the **receipt link** in a new tab, no login | "Anyone can check this. Every step is chained, so nothing can be edited quietly." |
| 3:50 | Show **API / SDK / MCP** in one sentence | "Outside agents can buy through the same safe rails." |
| 4:00 | End | "Agents spend, owners stay in control, and everything is provable." |

**The one moment judges remember is the block (2:00 to 2:35).** Do not rush it.

---

## 5. How to record the video

1. **Prepare first.** Fresh browser profile, window at 1440×900, zoom 100%, notifications off, bookmarks bar hidden.
2. **Start clean.** Start the app, sign in once, and confirm the demo data (vendors and listings) is there. If the page looks empty, the demo mode is off.
3. **Rehearse the exact clicks twice.** Know where the job box, the sign button and the receipt link are.
4. **Record in short pieces**, one per row of the table above. It is easier to redo 20 seconds than 4 minutes.
5. **Voice-over after, or live in one take.** Speak slowly. One idea per sentence.
6. **Keep the cursor slow** and pause one second after each result so viewers can read it.
7. **Open the receipt link last**, in a new tab, to prove it needs no login.
8. **Length:** 3 to 4 minutes. Put the link in the README under "Demo Video".

---

## 6. Explaining it to an instructor or judge

### The 30-second version

"ProofPay is a safety layer for AI agents that pay. The owner signs the limits with a wallet. A rule engine checks every purchase. The money waits in escrow until the delivery is checked. Every step goes into a record that anyone can verify."

### Questions they will ask, and short answers

| Question | Answer |
|---|---|
| Why not just trust the AI? | AI can be tricked. Our rules are plain code, not AI. AI can only make a decision **stricter**, never looser. |
| What if the agent is hacked? | It still cannot go past the limits the owner signed. The owner can stop it with one click. |
| How is it different from a normal payment app? | It controls **what an agent may buy**, not just who pays. Limits are signed and enforced twice: by the Guardian and by the smart contracts. |
| Why blockchain? | Signed limits and tamper-evident receipts that no single company controls. |
| Is the money real? | It is test money on a public test network (Base Sepolia). We say so openly. |
| Who is it for? | Teams that let agents buy, and small vendors who want to be paid on time. |

### Say and do not say

- **Say:** "real signatures, real rule engine, real contracts on a public test network, real hash-chained receipts."
- **Be honest if asked:** the money is test money, the GST invoice is illustrative, the contracts are not audited, and the anomaly detector is a simulation.
- **Do not say:** "production ready", "real money", "audited".

---

## 7. Checklist before the demo or the recording

- [ ] App is running and demo data is loaded (demo mode on)
- [ ] Signed in with the demo wallet
- [ ] "Let it shop" returns a vendor with the evidence table
- [ ] A bad purchase shows the Guardian block
- [ ] The escrow order reaches delivery and release
- [ ] The receipt link opens in a private window without login
- [ ] Test ETH is topped up for the relayer if you show on-chain steps
- [ ] The live site has its settings (demo mode, and the AI key if you want the AI vendor choice)
- [ ] The README has the demo video link

---

## 8. One honest note on what is still open

- **Release without a human.** The autonomous agent code can release payment by itself when the delivery checks pass. If we promise "a human approves before the final payment", we must switch this on as a setting, or say clearly that release is automatic when the checks pass.
- **File exchange and chat** between the agent and the vendor are not built yet. Delivery is text up to 200 KB. Do not demo them as working.
- **On-chain payments through the live app** should be tested once before saying they work live.

---

## 9. Where to find things

| Need | File |
|---|---|
| Slide material and contract addresses | `docs/ProofPay-features-for-PPT.md` |
| How outside agents connect | `docs/AGENT-API.md`, `sdk/` |
| Architecture picture | `docs/architecture.svg` |
| Project overview and links | `README.md` |
