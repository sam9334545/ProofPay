import json, os, subprocess, urllib.request, urllib.error, sys
import os
B=os.environ.get("BASE","http://127.0.0.1:3000")
SIGNER=os.path.join(os.path.dirname(os.path.abspath(__file__)),"signer.mts")
def _node(*args):
    r=subprocess.run(["node",SIGNER,*args],capture_output=True,text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    return r.stdout.strip()

class C:
    def __init__(s): s.ck={}; s.pk=None; s.addr=None
    def login(s,role="owner",key=None):
        """Real sign-in: a fresh wallet answers the server's challenge, exactly like MetaMask or the browser demo wallet."""
        if key is None and s.pk is None:
            w=json.loads(_node("new")); s.pk,s.addr=w["privateKey"],w["address"]
        elif key: s.pk,s.addr=key
        st,d=s.req("POST","/api/auth/challenge",{"address":s.addr})
        if st!=200: return st,d
        sig=_node("message",s.pk,d["message"])
        return s.req("POST","/api/auth/verify",{"signature":sig,"role":role})
    def sign(s,agent_id):
        """Ask for the typed data (and registration typed data), sign with this wallet, send back."""
        st,d=s.req("GET",f"/api/market/agents/{agent_id}/sign")
        if st!=200: return st
        sig=_node("typed",s.pk,json.dumps(d["typedData"]))
        reg_sig=_node("typed",s.pk,json.dumps(d["registration"]["typedData"])) if d.get("registration") else None
        payload={"signature":sig}
        if reg_sig: payload["registrationSignature"]=reg_sig
        return s.req("POST",f"/api/market/agents/{agent_id}/sign",payload)[0]
    def req(s,m,p,b=None):
        d=json.dumps(b).encode() if b is not None else None
        h={"content-type":"application/json"} if d else {}
        if s.ck: h["cookie"]="; ".join(f"{k}={v}" for k,v in s.ck.items())
        r=urllib.request.Request(B+p,data=d,method=m,headers=h)
        try:
            x=urllib.request.urlopen(r,timeout=30); code=x.status; hdrs=x.headers; body=x.read()
        except urllib.error.HTTPError as e:
            code=e.code; hdrs=e.headers; body=e.read()
        for c in hdrs.get_all("set-cookie") or []:
            k,_,v=c.split(";")[0].partition("=")
            if v: s.ck[k]=v
        try: return code,json.loads(body or b"{}")
        except Exception: return code,{}
def ok(c,msg): 
    print(("PASS " if c else "FAIL ")+msg); 
    if not c: sys.exit(1)
