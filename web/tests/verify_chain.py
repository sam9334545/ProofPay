#!/usr/bin/env python3
"""
Independent check of ProofPay's hash chain, written separately from the app (Python + hashlib only).

  python3 tests/verify_chain.py --selftest
  python3 tests/verify_chain.py --url http://127.0.0.1:3000/api/verify/<token>
  python3 tests/verify_chain.py receipt.json

If this agrees with the app, the format is not just self-consistent: a stranger could rebuild it.
"""
import hashlib, json, sys, urllib.request

GENESIS = "GENESIS"

def canonical(v):
    if isinstance(v, list): return "[" + ",".join(canonical(x) for x in v) + "]"
    if isinstance(v, dict): return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical(v[k]) for k in sorted(v)) + "}"
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

def body(e):
    return canonical({k: e[k] for k in ("seq", "orderId", "type", "actor", "at", "payload")})

def sha(text): return hashlib.sha256(text.encode("utf-8")).hexdigest()

def verify(events, head=None, count=None):
    for i, e in enumerate(events):
        if e["orderId"] != events[0]["orderId"]: return False, i, "different order"
        if e["seq"] != i + 1: return False, i, "seq"
        if e["prevHash"] != (GENESIS if i == 0 else events[i - 1]["hash"]): return False, i, "prevHash"
        if sha(e["prevHash"] + body(e)) != e["hash"]: return False, i, "content/hash"
    if count is not None and count != len(events): return False, len(events), "count mismatch (events removed or added)"
    if head and events and head != events[-1]["hash"]: return False, len(events) - 1, "head mismatch"
    return True, None, None

def selftest():
    # Same fixed vector as tests/hashchain.test.mts
    e = {"seq": 1, "orderId": "or_known", "type": "ESCROW_FUNDED", "actor": "owner", "at": 1700000000000, "payload": {"amount": 1400, "demo": False}}
    assert body(e) == '{"actor":"owner","at":1700000000000,"orderId":"or_known","payload":{"amount":1400,"demo":false},"seq":1,"type":"ESCROW_FUNDED"}', body(e)
    got = sha(GENESIS + body(e))
    assert got == "a24af8161f07a0934cd604ec274a8fccac500a2fd9feb8272616ff8db17b755f", got
    chain, prev = [], GENESIS
    for i in range(8):
        ev = {"seq": i + 1, "orderId": "or_py", "type": "T%d" % i, "actor": "vendor", "at": 1700000000000 + i, "payload": {"amount": 100 + i, "note": "नमस्ते 😀", "ok": True, "none": None}}
        ev["prevHash"] = prev; ev["hash"] = sha(prev + body(ev)); prev = ev["hash"]; chain.append(ev)
    assert verify(chain, chain[-1]["hash"], 8)[0]
    bad = json.loads(json.dumps(chain)); bad[3]["payload"]["amount"] = 1
    assert verify(bad) == (False, 3, "content/hash")
    assert not verify(chain[:5], chain[-1]["hash"], 8)[0]
    print("selftest passed: known answer, unicode payload, edit and truncation detected")

def main(argv):
    if "--selftest" in argv: return selftest()
    if "--url" in argv:
        data = json.load(urllib.request.urlopen(argv[argv.index("--url") + 1]))
    else:
        data = json.load(open(argv[0]))
    ok, bad, why = verify(data["events"], data.get("headHash"), data.get("eventCount"))
    print("VERIFIED: %d events, head %s" % (len(data["events"]), (data.get("headHash") or "")[:16]) if ok else "BROKEN at event index %s: %s" % (bad, why))
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main(sys.argv[1:])
