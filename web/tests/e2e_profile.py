from e2e_lib import *
import urllib.request
own, ven = C(), C()
ok(own.login("owner")[0]==200,"owner login")
ok(ven.login("vendor")[0]==200,"vendor login")
ok(own.req("POST","/api/market/account",{"org":"ProfCo","contact":"Pat"})[0]==200,"owner account")
ok(ven.req("POST","/api/market/account",{"org":"SellCo","contact":"Sam","category":"RESEARCH"})[0]==200,"vendor account")
# edit profile
s,d=own.req("PATCH","/api/market/account",{"org":"ProfCo Renamed","contact":"Pat Q","gst":"22aaaaa0000a1z5"}); ok(s==200 and d["org"]=="ProfCo Renamed" and d["gst"]=="22AAAAA0000A1Z5","owner edits profile (gst upper-cased)")
ok(own.req("PATCH","/api/market/account",{"org":"","contact":"x"})[0]==400,"empty name rejected")
s,d=ven.req("PATCH","/api/market/account",{"org":"SellCo 2","contact":"Sam","category":"DESIGN"}); ok(s==200 and d["category"]=="DESIGN","vendor edits category")
s,d=ven.req("POST","/api/market/services",{"title":"Logo design","description":"","category":"DESIGN","price":500,"turnaroundHours":24}); SV=d["id"]
s,d=own.req("GET","/api/market/services"); ok(any(x["vendorName"]=="SellCo 2" for x in d["services"]),"renamed vendor shows on listings")
# a purchase to create activity
s,d=own.req("POST","/api/market/agents",{"draft":{"task":"design","category":"DESIGN","budget":3000,"parentId":None,"ttlHours":24},"via":"manual"}); A=d["id"]; ok(own.sign(A)==200,"owner signs the agent")
s,d=own.req("POST","/api/market/orders",{"agentId":A,"serviceId":SV,"amount":500,"task":"Logo","criteria":{}}); O=d["id"]
own.req("POST","/api/market/orders/"+O,{"action":"fund"})
s,d=ven.req("GET","/api/market/activity"); ok(s==200 and len(d["items"])>=2,"vendor activity feed has %d items"%len(d["items"]))
s,d=own.req("GET","/api/market/activity"); ok(len(d["items"])>=2,"owner activity feed has %d items (incl. guardian)"%len(d["items"]))
ok(all(i["event"]["orderId"]==O for i in d["items"]),"feed only has own orders")
ok(C().req("GET","/api/market/activity")[0]==401,"activity needs login")
# export
import urllib.request
def raw(c,p):
    h={"cookie":"; ".join(f"{k}={v}" for k,v in c.ck.items())}
    r=urllib.request.urlopen(urllib.request.Request(B+p,headers=h)); return r.status,r.headers,json.loads(r.read())
st,h,ex=raw(own,"/api/market/export"); ok(st==200 and "attachment" in h["content-disposition"] and ex["account"]["org"]=="ProfCo Renamed" and len(ex["agents"])==1,"owner export has account + agents + orders")
st,h,ex=raw(ven,"/api/market/export"); ok(len(ex["services"])==1 and len(ex["orders"])==1 and len(ex["orders"][0]["owner"])<20,"vendor export is scoped and masks the buyer address")
# delete: blocked while money is in escrow
ok(own.req("DELETE","/api/market/account",{"confirm":"DELETE"})[0]==409,"cannot delete while escrow is open")
ok(own.req("DELETE","/api/market/account",{})[0]==400,"delete needs the typed confirmation")
own.req("POST","/api/market/orders/"+O,{"action":"cancel"})
ok(own.req("DELETE","/api/market/account",{"confirm":"DELETE"})[0]==200,"owner side deleted once escrow is clear")
s,d=own.req("GET","/api/market/account"); ok(d["account"] is None,"account is gone")
ok(own.req("GET","/api/market/agents")[0]==200 and own.req("GET","/api/market/agents")[1]["agents"]==[],"agents removed")
ok(ven.req("DELETE","/api/market/account",{"confirm":"DELETE"})[0]==200,"vendor side deleted")
s,d=ven.req("GET","/api/market/services?mine=1"); ok(d["services"]==[],"vendor listings removed")
print("ALL PROFILE CHECKS PASSED")
