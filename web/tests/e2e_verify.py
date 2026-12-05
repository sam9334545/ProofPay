"""End-to-end checks of the verification link, the public receipt, and tamper detection. Needs the app running."""
import json, subprocess, sys, os, urllib.request
from e2e_lib import *
sys.path.insert(0, os.path.dirname(__file__))
import verify_chain as vc

own, ven, stranger = C(), C(), C()
ok(own.login("owner")[0]==200,"owner login")
ok(ven.login("vendor")[0]==200,"vendor login")
ok(own.req("POST","/api/market/account",{"org":"Very Secret Org","contact":"Private Person"})[0]==200,"owner account")
ok(ven.req("POST","/api/market/account",{"org":"Hidden Vendor Ltd","contact":"V","category":"DATA_PROCESSING"})[0]==200,"vendor account")
s,d=own.req("POST","/api/market/agents",{"draft":{"task":"secret job","category":"DATA_PROCESSING","budget":5000,"parentId":None,"ttlHours":24},"via":"manual"}); A=d["id"]; ok(own.sign(A)==200,"owner signs the agent")
s,d=ven.req("POST","/api/market/services",{"title":"Tidy","description":"","category":"DATA_PROCESSING","price":400,"turnaroundHours":24}); SV=d["id"]
s,d=own.req("POST","/api/market/orders",{"agentId":A,"serviceId":SV,"amount":400,"task":"Top secret customer list","criteria":{"format":"csv","minChars":5}}); O=d["id"]
own.req("POST",f"/api/market/orders/{O}",{"action":"fund"})
ven.req("POST",f"/api/market/orders/{O}",{"action":"accept"})
TEXT="id,name\n1,Al\n2,Bo\n"
s,d=ven.req("POST",f"/api/market/orders/{O}",{"action":"submit","name":"out.csv","text":TEXT}); ok(s==200,"delivered")
SHA=d["deliverable"]["sha256"]
own.req("POST",f"/api/market/orders/{O}",{"action":"release"})

# sharing
ok(stranger.req("POST",f"/api/market/orders/{O}/share",{"action":"create"})[0]==401,"anonymous cannot share")
ok(C().req("GET",f"/api/verify/{'0'*32}")[0]==404,"unknown token is 404")
ok(C().req("GET","/api/verify/short")[0]==404,"malformed token is 404")
s,d=own.req("POST",f"/api/market/orders/{O}/share",{"action":"create"}); ok(s==200 and len(d["token"])==32,"owner creates a link"); T=d["token"]
s2,d2=ven.req("POST",f"/api/market/orders/{O}/share",{"action":"create"}); ok(d2["token"]==T,"vendor gets the same link")
s,d=own.req("GET",f"/api/market/orders/{O}"); ok(d["chainOk"] is True and d["head"]["count"]==len(d["events"]),"participant view: chain ok, head recorded")

# public receipt
anon=C(); s,r=anon.req("GET",f"/api/verify/{T}"); ok(s==200,"public receipt needs no login")
txt=json.dumps(r)
for secret in ["Very Secret","Private Person","Hidden Vendor","Top secret","secret job"]:
    ok(secret not in txt,"receipt does not leak: "+secret)
cap=r["capsule"]; ok(cap and cap["signer"]==own.addr,"receipt carries the owner's signature proof")
ok(ven.addr not in txt,"the vendor's wallet address is not in the receipt")
ok(txt.count(own.addr)>=1 and json.dumps({**r,"capsule":None}).count(own.addr)==0,"the owner's wallet appears only inside the signature proof")
import e2e_lib
rec=e2e_lib._node("recover",json.dumps(cap["typedData"]),cap["signature"]); ok(rec==cap["signer"],"independent recovery of the signer from the public data: "+rec[:10]+"...")
bad=json.loads(json.dumps(cap["typedData"])); bad["message"]["budgetCents"]=str(int(bad["message"]["budgetCents"])+1)
ok(e2e_lib._node("recover",json.dumps(bad),cap["signature"])!=cap["signer"],"an edited budget no longer matches the signature")
ok(r["eventCount"]==len(r["events"])==5 and r["deliverableSha256"]==SHA,"receipt has 5 events and the delivery hash")

# independent verification in Python (different implementation, hashlib only)
good,bad,why=vc.verify(r["events"],r["headHash"],r["eventCount"]); ok(good,"python verifies the live receipt independently")
ok(vc.sha(TEXT)==r["deliverableSha256"],"file hash recomputed in python matches the delivered hash")
ok(vc.sha(TEXT+"x")!=r["deliverableSha256"],"a changed file does not match")
# command-line tool against the live URL
res=subprocess.run([sys.executable,os.path.join(os.path.dirname(__file__),"verify_chain.py"),"--url",f"{B}/api/verify/{T}"],capture_output=True,text=True)
ok(res.returncode==0 and "VERIFIED" in res.stdout,"verify_chain.py --url says: "+res.stdout.strip())

# tamper the downloaded copy in every way a cheat might try
import copy
def broken(mut):
    ev=copy.deepcopy(r["events"]); mut(ev); return not vc.verify(ev,r["headHash"],r["eventCount"])[0]
def m1(e): e[1]["payload"]["amount"]=1
def m2(e): e.pop()
def m3(e): e[2],e[3]=e[3],e[2]
def m4(e): e.pop(1)
def m5(e): e[0]["actor"]="vendor"
def m6(e): e.append(copy.deepcopy(e[1]))
for name,m in [("edit amount",m1),("delete newest",m2),("swap two",m3),("delete middle",m4),("change actor",m5),("replay old event",m6)]:
    ok(broken(m),"python catches: "+name)

# revoke
ok(own.req("POST",f"/api/market/orders/{O}/share",{"action":"revoke"})[0]==200,"owner turns the link off")
ok(C().req("GET",f"/api/verify/{T}")[0]==404,"revoked link is 404")
# vendor cannot see/share someone else's order
other=C(); other.login("vendor"); other.req("POST","/api/market/account",{"org":"X","contact":"Y"})
ok(other.req("POST",f"/api/market/orders/{O}/share",{"action":"create"})[0]==404,"uninvolved vendor cannot create a link")
# rate limit: hammer the public endpoint
codes=[C().req("GET",f"/api/verify/{'1'*32}")[0] for _ in range(75)]
ok(429 in codes,"public endpoint is rate limited after many requests")
print("ALL VERIFICATION CHECKS PASSED")
