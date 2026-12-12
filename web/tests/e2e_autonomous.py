import json, os, subprocess, urllib.error, urllib.request
from e2e_lib import B, C, ok


def bearer_req(method, path, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Authorization": f"Bearer {token}"}
    if data is not None:
        headers["content-type"] = "application/json"
    req = urllib.request.Request(B + path, data=data, method=method, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=30)
        return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


# 1. Unauthenticated / invalid bearer tokens rejected cleanly
st, _ = bearer_req("GET", "/api/agent/me", "pp_agt_badprefix_badsecretvalue")
ok(st == 401, "invalid agent bearer token returns 401")

# 2. Setup human Owner and Vendor via wallet sign-in
owner = C()
ok(owner.login("owner")[0] == 200, "owner login")
ok(owner.req("POST", "/api/market/account", {"org": "Autonomous Corp", "contact": "auto@example.com"})[0] == 200, "owner account")

vendor = C()
ok(vendor.login("vendor")[0] == 200, "vendor login")
ok(vendor.req("POST", "/api/market/account", {"org": "AgentVendor Co", "contact": "bot@example.com", "category": "DATA_PROCESSING"})[0] == 200, "vendor account")

st, svc_ok = vendor.req(
    "POST",
    "/api/market/services",
    {
        "title": "Clean and deduplicate customer CSV",
        "description": "Deduplicates customer rows and validates CSV columns",
        "category": "DATA_PROCESSING",
        "price": 1400,
        "floorPrice": 1100,
        "autoNegotiate": True,
        "agentBacked": True,
        "turnaroundHours": 6,
    },
)
ok(st == 200 and svc_ok.get("agentBacked") is True, "vendor publishes agent-backed negotiable CSV service")

st, _ = vendor.req(
    "POST",
    "/api/market/services",
    {
        "title": "4K Streaming Entertainment Bundle",
        "description": "Team video entertainment subscription",
        "category": "ENTERTAINMENT",
        "price": 900,
        "turnaroundHours": 1,
    },
)
ok(st == 200, "vendor publishes out-of-policy entertainment service")

# 3. Owner creates + signs autonomous buyer agent, mints scoped pp_agt_ token
st, agent = owner.req(
    "POST",
    "/api/market/agents",
    {
        "via": "manual",
        "draft": {
            "name": "AutoAgent-1",
            "parentId": None,
            "category": "DATA_PROCESSING",
            "budget": 5000,
            "ttlHours": 24,
            "mode": "autonomous",
            "task": "Clean and deduplicate customer CSV files",
            "policy": {"perTxCap": 2500, "reviewAbove": 2000},
        },
    },
)
ok(st == 200, "owner creates autonomous agent")
ok(owner.sign(agent["id"]) == 200, "owner signs EIP-712 v2 limits")

st, agt_tok = owner.req("POST", f"/api/market/agents/{agent['id']}/token", {"label": "e2e-runner"})
ok(st == 200 and agt_tok.get("token", "").startswith("pp_agt_"), "owner mints scoped agent token")
buyer_key = agt_tok["token"]

# Vendor mints seller agent token (pp_vnd_)
st, vnd_tok = vendor.req("POST", "/api/market/vendor/token", {"label": "e2e-seller"})
ok(st == 200 and vnd_tok.get("token", "").startswith("pp_vnd_"), "vendor mints scoped seller token")
seller_key = vnd_tok["token"]

# 4. External Buyer Agent discovers, checks mandate, negotiates, buys & auto-funds WITHOUT owner session cookie
st, me = bearer_req("GET", "/api/agent/me", buyer_key)
ok(st == 200 and me["agentId"] == agent["id"] and me["mode"] == "autonomous", "external buyer agent reads mandate via Bearer key")

st, disc = bearer_req("GET", "/api/agent/discover?q=csv", buyer_key)
ok(
    st == 200
    and disc["total"] == 1
    and disc["services"][0]["withinMandate"] is True
    and "floorPrice" not in disc["services"][0]["service"],
    "external agent discovers agent-backed listing with floorPrice hidden",
)

st, run_good = bearer_req("POST", "/api/agent/run", buyer_key, {"goal": "Clean and deduplicate customer CSV"})
ok(
    st == 200
    and run_good["outcome"] == "FUNDED_ON_CHAIN_READY"
    and run_good["order"]["status"] == "PENDING"
    and run_good["order"]["amount"] <= 1400,
    "external agent autonomously discovered, negotiated, passed Guardian, and funded escrow",
)
order_id = run_good["order"]["id"]

# 4b. Buyer shares a messy CSV with an unallowed sensitive column (`ssn`) -> ProofPay strips `ssn` server-side
st, shared = bearer_req(
    "POST",
    "/api/agent/datasets",
    buyer_key,
    {
        "vendor": run_good["selectedService"]["vendor"],
        "orderId": order_id,
        "title": "Messy Customers CSV",
        "fieldsAllowed": ["id", "email"],
        "content": "id,email,ssn\n1,ALICE@EXAMPLE.COM,999-00-1111\n1,alice@example.com,999-00-1111\n2,bob@example.com,999-00-2222",
    },
)
ok(st == 200 and "999-00-1111" not in shared.get("scopedPayload", ""), "buyer agent shared field-minimized CSV (sensitive column stripped)")

# 5. External Buyer Agent attempts out-of-policy entertainment purchase -> BLOCKED BY GUARDIAN
st, run_bad = bearer_req("POST", "/api/agent/run", buyer_key, {"goal": "4K Streaming Entertainment Bundle"})
ok(st == 200 and run_bad["outcome"] == "BLOCKED_BY_GUARDIAN" and run_bad["order"]["status"] == "BLOCKED", "external agent off-policy purchase blocked by Guardian")

# 6. External Seller Agent receives funded order + scoped dataset, accepts, and delivers real cleaned CSV via seller-worker-agent.mjs
st, s_ds = bearer_req("GET", f"/api/agent/seller/datasets?orderId={order_id}", seller_key)
ok(st == 200 and len(s_ds["datasets"]) == 1 and "999-00-1111" not in s_ds["datasets"][0].get("scopedPayload", ""), "seller agent reads only ACTIVE field-minimized dataset")

st, s_orders = bearer_req("GET", "/api/agent/seller/orders?status=PENDING", seller_key)
ok(st == 200 and any(o["id"] == order_id for o in s_orders["orders"]), "external seller agent sees funded order")

worker_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "sdk", "seller-worker-agent.mjs"))
w_proc = subprocess.run(
    ["node", worker_path, "--once"],
    text=True,
    capture_output=True,
    timeout=20,
    env={**os.environ, "PROOFPAY_URL": B, "SELLER_AGENT_KEY": seller_key},
)
ok(w_proc.returncode == 0 and "1 duplicates removed" in w_proc.stdout, "external seller-worker-agent.mjs genuinely deduplicated CSV and delivered it")

# 7. External Buyer Agent verifies deliverable & settles payout autonomously
st, settled = bearer_req("POST", f"/api/agent/orders/{order_id}/settle", buyer_key, {})
ok(st == 200 and settled["action"] == "released" and settled["order"]["status"] == "RELEASED", "external buyer agent verified checks and settled escrow")

# 8. Test real MCP stdio subprocess against live HTTP server
mcp_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "sdk", "proofpay-mcp-server.mjs"))
mcp_input = "\n".join(
    [
        json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize"}),
        json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "proofpay_get_mandate", "arguments": {}}}),
    ]
) + "\n"
proc = subprocess.run(
    ["node", mcp_path],
    input=mcp_input,
    text=True,
    capture_output=True,
    timeout=20,
    env={**os.environ, "PROOFPAY_URL": B, "PROOFPAY_AGENT_KEY": buyer_key},
)
ok(proc.returncode == 0 and "AutoAgent-1" in proc.stdout, "live stdio MCP server initialize + proofpay_get_mandate succeeded")

# 9. Token revocation blocks subsequent calls immediately
st, _ = owner.req("DELETE", f"/api/market/agents/{agent['id']}/token")
ok(st == 200, "owner revoked buyer agent token")
st, _ = bearer_req("GET", "/api/agent/me", buyer_key)
ok(st == 401, "revoked buyer agent token immediately rejected with 401")

print("ALL AUTONOMOUS AGENT + SDK/MCP E2E CHECKS PASSED")
