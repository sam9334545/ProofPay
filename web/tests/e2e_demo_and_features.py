from e2e_lib import *
import e2e_lib
import time

CLEANCO_KEY = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
STREAMFLIX_KEY = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"
CLEAN_ADDR = "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc"

own, ven = C(), C()
ok(own.login("owner")[0] == 200, "owner login")
ok(ven.login("vendor")[0] == 200, "vendor login")
ok(own.req("POST", "/api/market/account", {"org": "Acme Demo", "contact": "Priya"})[0] == 200, "owner account")
ok(ven.req("POST", "/api/market/account", {"org": "Vendor X", "contact": "Raj", "category": "DATA_PROCESSING"})[0] == 200, "vendor account")

# 1. Guided 4-minute Acme demo: signed test-wallet vendors -> sign A -> Helper B -> BLOCK -> revoke B -> legit CleanCo -> signed deliver -> release -> share
s, d = own.req("POST", "/api/market/demo/scenario", {
    "step": "setup",
    "cleanSignature": e2e_lib._node("message", CLEANCO_KEY, "ProofPay DEMO vendor setup"),
    "streamSignature": e2e_lib._node("message", STREAMFLIX_KEY, "ProofPay DEMO vendor setup"),
})
ok(s == 200 and d["agentA"]["name"] == "Agent A (Acme)" and d["cleanService"]["demo"] is True and d.get("extraServicesCount") == 6, "demo setup created Agent A + [DEMO] vendors + 6 extra multi-category DEMO listings")
s_sv, d_sv = own.req("GET", "/api/market/services")
ok(s_sv == 200 and any("[DEMO] BytePolish" in sv.get("vendorName", "") for sv in d_sv["services"]), "competing [DEMO] BytePolish Labs listing available for discovery")
ok(any("[DEMO] Apex Analytics" in sv.get("vendorName", "") for sv in d_sv["services"]) and any("[DEMO] VaultData" in sv.get("vendorName", "") for sv in d_sv["services"]), "over-cap and negotiable [DEMO] vendors available")
ok(len(own.req("GET", "/api/market/orders")[1]["orders"]) == 0, "demo setup creates zero fake orders or fake history")
A = d["agentA"]["id"]
CLEAN_SV = d["cleanService"]["id"]
STREAM_SV = d["streamService"]["id"]

ok(own.sign(A) == 200, "owner manually signs Agent A (v2 + AgentRegistry)")
s_dry, d_dry = own.req("POST", f"/api/market/agents/{A}/run", {"goal": "enterprise CSV data cleanup", "dryRun": True})
ok(s_dry == 200 and any("Enterprise Data Warehouse" in r.get("title", "") and "cap" in r.get("reason", "").lower() for r in d_dry.get("rejectedCandidates", [])), "autonomous dryRun visibly rejects over-cap [DEMO] Apex Analytics Cloud")

s, d = own.req("POST", "/api/market/demo/scenario", {"step": "create_helper", "parentId": A})
ok(s == 200 and d["helperB"]["budget"] == 1500, "Helper B created with 1500 budget")
B = d["helperB"]["id"]
ok(own.sign(B) == 200, "owner manually signs Helper B")

s, d = own.req("POST", "/api/market/demo/scenario", {"step": "attempt_blocked", "agentId": B, "serviceId": STREAM_SV})
ok(s == 200 and d["order"]["status"] == "BLOCKED", "Helper B StreamFlix purchase BLOCKED")
ok(d["order"]["verdict"]["aiAdvisory"]["source"] in ("deterministic", "openai"), "AI advisory attached")
ok(d["order"].get("intent") is not None and d["order"].get("attestation") is not None, "agent PurchaseIntent + Guardian attestation generated")

s, d = own.req("PATCH", "/api/market/agents", {"id": B})
ok(s == 200 and any(a["id"] == B and a["status"] == "revoked" for a in d["agents"]), "owner revokes Helper B")

s, d = own.req("POST", "/api/market/demo/scenario", {"step": "propose_legit", "agentId": A, "serviceId": CLEAN_SV})
ok(s == 200 and d["order"]["status"] == "PROPOSED", "Agent A CleanCo purchase APPROVED")
O = d["order"]["id"]

ok(own.req("POST", "/api/market/orders/" + O, {"action": "fund"})[0] == 200, "owner funds escrow")
vendor_sig = e2e_lib._node("message", CLEANCO_KEY, f"ProofPay DEMO vendor_deliver:{O}:{CLEAN_ADDR}")
s, d = own.req("POST", "/api/market/demo/scenario", {"step": "vendor_deliver", "orderId": O, "vendorSignature": vendor_sig})
ok(s == 200 and d["order"]["status"] == "SUBMITTED" and "user1@example.com" in d["order"]["deliverable"]["text"], "CleanCo delivers synthetic DEMO CSV")
ok(own.req("POST", "/api/market/orders/" + O, {"action": "release"})[0] == 200, "owner manually releases payment")
s, d = own.req("POST", f"/api/market/orders/{O}/share", {"action": "create"})
ok(s == 200 and len(d["token"]) == 32, "public verification link generated")

# 2. Ask-Owner / reviewAbove confirm flow through API route
s, d = own.req("POST", "/api/market/agents", {
    "draft": {"task": "Clean data carefully", "category": "DATA_PROCESSING", "budget": 1000, "parentId": None, "ttlHours": 24, "mode": "ask_owner"}
})
ok(s == 200, "ask_owner agent created")
ASK_ID = d["id"]
ok(own.sign(ASK_ID) == 200, "ask_owner agent signed")
s, d = own.req("POST", "/api/market/orders", {"agentId": ASK_ID, "serviceId": CLEAN_SV, "amount": 1400 - 400, "task": "Clean"})
# CleanCo price is 1400, let's list a 500 service on ven
s2, sv2 = ven.req("POST", "/api/market/services", {"title": "Quick CSV Tidy", "description": "Clean data", "category": "DATA_PROCESSING", "price": 500, "turnaroundHours": 12})
ok(s2 == 200, "vendor lists 500 service")
s, d = own.req("POST", "/api/market/orders", {"agentId": ASK_ID, "serviceId": sv2["id"], "amount": 500, "task": "Clean CSV"})
ok(s == 200 and d["verdict"]["decision"] == "REVIEW", "ask_owner returns REVIEW")
O2 = d["id"]
ok(own.req("POST", "/api/market/orders/" + O2, {"action": "fund"})[0] == 409, "REVIEW cannot fund without confirm: true")
ok(own.req("POST", "/api/market/orders/" + O2, {"action": "fund", "confirm": True})[0] == 200, "REVIEW funds when confirm: true is sent")

# 2b. Negotiation Court fairness on O2 + Temporary Suspend/Resume + Contextual Reputation + Retry security
ok(ven.req("POST", "/api/market/orders/" + O2, {"action": "accept"})[0] == 200, "vendor accepts O2")
ok(ven.req("POST", "/api/market/orders/" + O2, {"action": "submit", "name": "part.txt", "text": "Partial dataset"})[0] == 200, "vendor delivers O2")
s, d = own.req("POST", "/api/market/orders/" + O2, {"action": "dispute", "reason": "Only half rows processed", "vendorPct": 50})
ok(s == 200 and d["status"] == "DISPUTED", "owner escalates O2 to Negotiation Court")
ok(own.req("POST", "/api/market/orders/" + O2, {"action": "dispute_resolve"})[0] == 409, "buyer cannot settle before vendor responds")
s, d = ven.req("POST", "/api/market/orders/" + O2, {"action": "dispute_respond", "text": "Processed clean subset", "vendorPct": 80})
ok(s == 200 and d["dispute"]["stage"] == "SELLER_RESPONDED", "vendor responds in Negotiation Court")
ok(own.req("POST", "/api/market/orders/" + O2, {"action": "dispute_resolve", "vendorPct": 70, "resolvedBy": "arbitrator"})[0] == 403, "unauthorized arbitrator override blocked")
# Proposals disagree (50 vs 80), so rule evaluation (100% because format/minChars passed on time) applies!
s, d = own.req("POST", "/api/market/orders/" + O2, {"action": "dispute_resolve"})
ok(s == 200 and d["status"] == "SPLIT_SETTLED" and d["dispute"]["resolvedBy"] == "rule" and d["dispute"]["vendorPayout"] == 500, "Court settles disagreeing proposals fairly via rule evaluation")
ok(ven.req("POST", "/api/market/anchors/retry?orderId=" + O2, {})[0] == 403, "vendor cannot call anchor retry on owner order")
ok(own.req("POST", "/api/market/anchors/retry", {})[0] == 400, "anchor retry requires explicit orderId")

ok(own.req("PATCH", "/api/market/agents", {"id": ASK_ID, "action": "suspend", "reason": "Temp pause"})[0] == 200, "owner pauses agent temporarily")
s, d = own.req("POST", "/api/market/orders", {"agentId": ASK_ID, "serviceId": sv2["id"], "amount": 500, "task": "While paused"})
ok(s == 200 and d["status"] == "BLOCKED", "suspended agent purchase is BLOCKED")
ok(own.req("PATCH", "/api/market/agents", {"id": ASK_ID, "action": "resume"})[0] == 200, "owner resumes paused agent")
s, d = own.req("POST", "/api/market/orders", {"agentId": ASK_ID, "serviceId": sv2["id"], "amount": 500, "task": "After resume"})
ok(s == 200 and d["status"] == "PROPOSED", "resumed agent can propose again")

s, d = own.req("GET", "/api/market/reputation")
ok(s == 200 and d["derivedFromRealEvents"] is True and len(d["agents"]) >= 3 and len(d["vendors"]) >= 1, "contextual reputation returns real per-category stats")

# 3. Time Machine + Immune System + Dataset Sharing
s, d = own.req("POST", "/api/market/time-machine", {"atTime": int(time.time() * 1000) - 60000, "agentId": A, "serviceId": sv2["id"], "amount": 500})
ok(s == 200 and d["simulationOnly"] is True, "Time Machine historical replay succeeded")

s, d = own.req("GET", "/api/market/immune")
ok(s == 200 and d["simulated"] is True and d["totalBlockedAttempts"] >= 1, "Immune System reports SIMULATED alerts from real blocked attempts")

s, d = own.req("POST", "/api/market/datasets", {"agentId": A, "vendor": ven.addr, "title": "Q3 Sample", "fieldsAllowed": ["id", "region"], "content": "id,region\n1,KA"})
ok(s == 200, "owner shares dataset with vendor")
DS_ID = d["id"]
ok(len(ven.req("GET", "/api/market/datasets")[1]["datasets"]) == 1, "vendor sees authorized dataset")
ok(own.req("PATCH", "/api/market/datasets", {"id": DS_ID, "action": "revoke"})[0] == 200, "owner revokes dataset share")
ok(len(ven.req("GET", "/api/market/datasets")[1]["datasets"]) == 0, "revoked dataset immediately hidden from vendor")

# 4. Global Emergency Kill Switch
ok(own.req("POST", "/api/market/kill-switch", {"action": "activate"})[0] == 400, "kill switch requires explicit confirmation")
s, d = own.req("POST", "/api/market/kill-switch", {"action": "activate", "confirm": True, "reason": "E2E emergency test"})
ok(s == 200 and d["paused"] is True and d["activeAgentsCount"] == 0, "kill switch pauses account and revokes all active agents")
s, d = own.req("POST", "/api/market/orders", {"agentId": A, "serviceId": sv2["id"], "amount": 500, "task": "Post kill switch"})
ok(s == 200 and d["status"] == "BLOCKED", "post-kill-switch purchase is BLOCKED")
ok(own.req("POST", "/api/market/kill-switch", {"action": "resume"})[0] == 200, "owner resumes from kill switch")

# Adversarial DEMO checks: missing vendor signature refused, non-demo order refused, and other buyer's order refused
ok(own.req("POST", "/api/market/demo/scenario", {"step": "vendor_deliver", "orderId": O})[0] in (403, 409), "vendor_deliver without vendor signature refused")
non_demo_sig = e2e_lib._node("message", CLEANCO_KEY, f"ProofPay DEMO vendor_deliver:{O2}:{ven.addr}")
ok(own.req("POST", "/api/market/demo/scenario", {"step": "vendor_deliver", "orderId": O2, "vendorSignature": non_demo_sig})[0] == 403, "demo vendor_deliver refuses non-demo orders even with vendor signature")

# Other user cannot deliver an order belonging to own
other_owner = C()
ok(other_owner.login("owner")[0] == 200, "other owner login")
ok(other_owner.req("POST", "/api/market/demo/scenario", {"step": "vendor_deliver", "orderId": O, "vendorSignature": vendor_sig})[0] == 404, "other owner cannot trigger demo delivery for another buyer's order")

# Verify anchor retry 10/hr rate limit
retry_codes = [own.req("POST", f"/api/market/anchors/retry?orderId={O2}", {})[0] for _ in range(11)]
ok(429 in retry_codes, "anchor retry enforces 10/hr wallet rate limit (returns 429 on excess)")

# Hands-off mode: one job sentence with an amount. The agent asks for the file, hires a helper itself, shares the money,
# sends the file to the vendor we named, and waits for their delivery. The owner then reviews and pays.
s, d = own.req("POST", "/api/market/agents", {"draft": {"task": "Data work", "category": "DATA_PROCESSING", "budget": 5000, "parentId": None, "ttlHours": 24}, "via": "manual"})
JOB_AGENT = d["id"]
ok(own.sign(JOB_AGENT) == 200, "hands-off agent is signed by the owner")
JOB = "clean my customer data for 1000 rupees"
s, d = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": JOB})
ok(s == 200 and d.get("needsFile") is True and "file" in d["ask"].lower(), "the agent asks for the file before it goes anywhere")
FILE = {"name": "customers.csv", "text": "id,name,email\n1,Al,al@example.com\n1,Al,al@example.com\n2,Bo,bo@example.com\n"}
s, d = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": JOB, "file": {"name": "bad.bin", "text": "a\u0000b"}})
ok(s == 400, "a binary file is refused")
s, d = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": JOB, "file": {"name": "big.csv", "text": "x" * 100_001}})
ok(s == 400, "a file over 100 KB is refused")
s, d = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": JOB, "file": FILE, "vendor": "no such vendor"})
ok(s == 404, "naming a vendor that does not exist is refused, not guessed")
s, d = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": JOB, "file": FILE, "vendor": "Vendor X"})
ok(s == 200 and d["delegated"] is True and len(d["parts"]) == 1, "the agent hired a helper by itself for the job")
part = d["parts"][0]
ok(part["helper"]["budget"] == 1000 and d["budget"]["kept"] == 4000 and d["budget"]["jobBudget"] == 1000, "it gave the helper the 1000 named for the job and kept 4000 untouched")
ok(bool(part.get("why")) and part["outcome"] == "FUNDED_ON_CHAIN_READY" and part["vendor"] == "Vendor X", "it sent the job to the vendor we named and funded the escrow")
ok(part["waitingForVendor"] is True and part["delivered"] is False, "a real vendor is never faked: the agent waits for their delivery")
JOB_ORDER = part["orderId"]
s, vo = ven.req("GET", "/api/market/orders")
vorder = next((o for o in vo["orders"] if o["id"] == JOB_ORDER), None)
ok(vorder is not None and vorder["input"]["name"] == "customers.csv" and "al@example.com" in vorder["input"]["text"], "the vendor receives the buyer's file")
s, oo = own.req("GET", "/api/market/orders")
ok(any(o["id"] == JOB_ORDER and o.get("input") for o in oo["orders"]), "the owner sees the file they sent")
stranger2 = C()
ok(stranger2.login("vendor")[0] == 200, "an unrelated vendor logs in")
s, so = stranger2.req("GET", "/api/market/orders")
ok(all(o["id"] != JOB_ORDER for o in so.get("orders", [])) and "al@example.com" not in json.dumps(so), "an unrelated vendor cannot see the order or the file")
ok(own.req("POST", f"/api/market/orders/{JOB_ORDER}", {"action": "message", "text": "Please deduplicate by email."})[0] == 200, "owner sends private order message")
ok(ven.req("POST", f"/api/market/orders/{JOB_ORDER}", {"action": "message", "text": "On it, keeping newest rows."})[0] == 200, "vendor replies on order thread")
ok(stranger2.req("POST", f"/api/market/orders/{JOB_ORDER}", {"action": "message", "text": "intruder"})[0] in (403, 404), "stranger blocked from order chat")
s_vid, d_vid = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": "edit my video for 500 rupees"})
ok(s_vid == 200 and d_vid.get("needsFile") is False and "link" in (d_vid.get("needs") or []), "non-file video job asks for link instead of file")
ok(ven.req("POST", f"/api/market/orders/{JOB_ORDER}", {"action": "accept"})[0] == 200, "the vendor accepts")
s, dv = ven.req("POST", f"/api/market/orders/{JOB_ORDER}", {"action": "submit", "name": "cleaned.csv", "text": "id,name,email\n1,Al,al@example.com\n2,Bo,bo@example.com\n"})
ok(s == 200 and dv["status"] == "SUBMITTED", "the vendor uploads the cleaned file")
s, d2 = own.req("GET", "/api/market/agents")
helpers = [a for a in d2["agents"] if a.get("parentId") == JOB_AGENT]
ok(len(helpers) == 1 and helpers[0]["capsule"]["delegatedBy"], "the helper shows in the agent tree with a delegated, parent-signed capsule")
s, d3 = own.req("POST", f"/api/market/agents/{JOB_AGENT}/job", {"job": "clean data for 99999 rupees and check emails", "noFile": True})
ok(s == 200 and d3["budget"]["jobBudget"] <= 4000, "an amount bigger than the agent has is capped to what it has free")

# Same, aimed at the demo listing: the demo vendor receives the file, delivers, the checks pass and the agent pays by itself.
s, d = own.req("POST", "/api/market/agents", {"draft": {"task": "Quick CSV tidy-up", "category": "DATA_PROCESSING", "budget": 3000, "parentId": None, "ttlHours": 24}, "via": "manual"})
DEMO_JOB_AGENT = d["id"]
ok(own.sign(DEMO_JOB_AGENT) == 200, "second hands-off agent signed")
s, d = own.req("POST", f"/api/market/agents/{DEMO_JOB_AGENT}/job", {"job": "fast clean-up of one small synthetic sample file for 1000 rupees", "file": FILE, "vendor": "CleanCo"})
p2 = d["parts"][0] if s == 200 else {}
ok(s == 200 and "[DEMO]" in (p2.get("vendor") or "") and p2.get("delivered") and p2.get("released"), "hands-off job with the demo vendor: hired, funded, delivered, checked and paid, with no human clicks (%s)" % p2.get("vendor"))

print("ALL DEMO AND NEW FEATURE E2E CHECKS PASSED")
