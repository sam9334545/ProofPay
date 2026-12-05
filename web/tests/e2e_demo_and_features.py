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
ok(s == 200 and d["agentA"]["name"] == "Agent A (Acme)" and d["cleanService"]["demo"] is True, "demo setup created Agent A + [DEMO] vendors")
A = d["agentA"]["id"]
CLEAN_SV = d["cleanService"]["id"]
STREAM_SV = d["streamService"]["id"]

ok(own.sign(A) == 200, "owner manually signs Agent A (v2 + AgentRegistry)")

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

print("ALL DEMO AND NEW FEATURE E2E CHECKS PASSED")
