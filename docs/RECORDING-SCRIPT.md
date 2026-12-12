# Recording script: buyer and seller, live

## Before you start
- App running at http://localhost:3004
- Window A (normal): the buyer. Window B (private/incognito): the seller. Put them side by side.
- Two normal tabs will not work: they share one login.
- The Guardian guides both windows. If you closed it, press "Ask the Guardian" at the bottom left.

## 1. Seller (window B)
1. Get started → choose "I sell services" → Sign up: ID `sharma.traders`, password of 8+ letters.
2. Enter the shop name and your name.
3. Get verified (made-up but correctly shaped values for the demo):
   - PAN `ABCDE1234F`, Udyam `UDYAM-RJ-17-0012345`, leave GSTIN empty
   - PIN `302001`, mobile `9876543210`
   - Say in the video: the format is checked, not confirmed with a government portal.
4. My services → add: name `Business laptop 16 GB`, category `Laptops and electronics`,
   price `36000`, lowest price `31000`.
5. My selling agent: Stock "Plenty", Work load "Normal", bulk `50`,
   orders "My agent accepts it if I am free".
6. Stay on this page.

## 2. Buyer (window A)
1. Get started → choose "I buy with agents" → Sign up: a different ID.
2. Organisation and name → open the dashboard.
3. Type: `I need 100 laptops with 16 GB, budget 45 lakh` → Send.
4. Point at the request cards (quantity, memory, budget, per laptop).
5. Choose **Autonomous** (or **Ask me first** to press Place yourself).

## 3. Both windows together
- The same negotiation plays on both screens, at most 3 messages from each side.
- Say: half of the seller's decision comes from its rules, half from AI. It never goes below the lowest price.
- One seat is for your real seller (marked "Real seller"); the other two are demo sellers. Say so.

## 4. Order
- Autonomous places it by itself. The money is held, not paid.
- The seller's agent accepts it. Pop-ups appear on both sides (spent, saved).

## 5. Proof
- Buyer: Orders → open the order → "See the live negotiation".
- Buyer: **Proof record** tab → show each hash, the previous hash, and "Chain checked".
- "Saved on the blockchain" only appears if it really was. Do not claim it otherwise.

## Optional: the seller says no
In the seller's service, set orders to "I accept or reject each order myself". Place a new order in
Autonomous mode, press Reject on the seller's side, and the buyer's agent moves to the next seller by itself.

## Honest lines to keep
- DemoINR is test money. The other sellers are demo sellers.
- AI cost for one request is well under one rupee (two small gpt-4o-mini calls).
