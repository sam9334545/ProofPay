"""End-to-end checks of market insights, price positioning and search, using only real accounts and real activity. Needs the app running."""
from e2e_lib import *
import uuid

own, ven, v2, v3, anon = C(), C(), C(), C(), C()
ok(own.login("owner")[0]==200,"owner login")
for c in (ven,v2,v3): ok(c.login("vendor")[0]==200,"vendor login")
ok(own.req("POST","/api/market/account",{"org":"Buyer Co","contact":"B"})[0]==200,"owner account")
ok(ven.req("POST","/api/market/account",{"org":"Pricey Data","contact":"P","category":"DATA_PROCESSING"})[0]==200,"vendor account")
ok(v2.req("POST","/api/market/account",{"org":"Dedupe Works","contact":"D","category":"DATA_PROCESSING"})[0]==200,"second vendor account")
ok(v3.req("POST","/api/market/account",{"org":"Format Fixers","contact":"F","category":"DATA_PROCESSING"})[0]==200,"third vendor account")
ok(anon.req("GET","/api/market/insights")[0]==401,"insights need a login")
ok(anon.req("GET","/api/market/search?q=x")[0]==401,"search needs a login")

# a brand new market: nothing is invented
s,d=ven.req("GET","/api/market/insights"); ok(s==200 and d["mine"]==[] and "includesDemo" not in d,"new seller: insights work on an empty market")
ok(d["trending"]==[] and d["opportunities"]==[] and d["searches"]==[],"no data means no invented trends, opportunities or searches")
ok(all(isinstance(x,str) and x for x in d["digest"]),"digest is plain sentences (%d)"%len(d["digest"]))
s,r=own.req("GET","/api/market/search"); ok(s==200 and r["total"]==0,"search on an empty market finds nothing, and says so")

# real listings from other vendors give a real reference price
s,x=v2.req("POST","/api/market/services",{"title":"Remove duplicates from customer data","description":"Dedupe CSV files","category":"DATA_PROCESSING","price":600,"turnaroundHours":12}); ok(s==200,"vendor 2 lists"); SV2=x["id"]
s,x=v3.req("POST","/api/market/services",{"title":"Fix CSV formats","description":"Tidy spreadsheets","category":"DATA_PROCESSING","price":700,"turnaroundHours":24}); ok(s==200,"vendor 3 lists")
s,d=ven.req("POST","/api/market/services",{"title":"Pricey CSV cleaning","description":"x","category":"DATA_PROCESSING","price":2400,"turnaroundHours":24}); SV=d["id"]; svc=d
s,d=ven.req("GET","/api/market/insights"); m=d["mine"][0]
ok(m["verdict"]=="above" and m["suggestedPrice"] and m["suggestedPrice"]<2400,"price helper says above market, suggests %s (reference: %s)"%(m["suggestedPrice"],m["referenceKind"]))
s,d2=ven.req("POST","/api/market/services",{**svc,"price":m["suggestedPrice"]}); ok(s==200 and d2["price"]==m["suggestedPrice"],"suggested price applied")
s,d=ven.req("GET","/api/market/insights"); ok(d["mine"][0]["verdict"]=="inline","after applying, the verdict is in line")
s,d2=ven.req("POST","/api/market/services",{**svc,"price":100}); s,d=ven.req("GET","/api/market/insights"); ok(d["mine"][0]["verdict"]=="below","a very low price is flagged as below market")

# real purchase -> real demand and real paid signals
A=own.req("POST","/api/market/agents",{"draft":{"task":"dedupe customers","category":"DATA_PROCESSING","budget":5000,"parentId":None,"ttlHours":24},"via":"manual"})[1]["id"]
ok(own.sign(A)==200,"owner signs the agent")
s,o=own.req("POST","/api/market/orders",{"agentId":A,"serviceId":SV2,"amount":650,"task":"Dedupe the file","criteria":{"format":"csv","minChars":5}}); ok(o["status"]=="PROPOSED","real purchase approved"); O=o["id"]
own.req("POST","/api/market/orders/"+O,{"action":"fund"}); v2.req("POST","/api/market/orders/"+O,{"action":"accept"})
v2.req("POST","/api/market/orders/"+O,{"action":"submit","name":"o.csv","text":"id,a\n1,2\n"}); own.req("POST","/api/market/orders/"+O,{"action":"release"})
s,d=ven.req("GET","/api/market/insights"); fs=d["focusStats"]
ok(fs["paid"] and fs["paid"]["count"]==1 and fs["thisWeek"]>=1,"insights now reflect exactly the one real paid job (paid=%s, demand=%s)"%(fs["paid"],fs["thisWeek"]))
ok(any(t["category"]=="DATA_PROCESSING" for t in d["trending"]),"trending now lists the category with real demand")

# search (buyer)
s,r=own.req("GET","/api/market/search?q=duplicates"); ok(s==200 and r["total"]>=1 and any(x["service"]["vendorName"]=="Dedupe Works" for x in r["results"]),"buyer finds Dedupe Works by 'duplicates'")
ok(all("badge" in x and set(x["badge"])=={"paid","acceptancePct","replyMs","isNew"} for x in r["results"]),"every result carries trust badges")
s,r=own.req("GET","/api/market/search?q=dedupe"); ok(any(x["service"]["vendorName"]=="Dedupe Works" for x in r["results"]),"synonym search: 'dedupe' finds it")
s,r=own.req("GET","/api/market/search?category=DATA_PROCESSING&sort=price_asc"); pr=[x["service"]["price"] for x in r["results"]]; ok(pr==sorted(pr) and len(pr)==3,"sorted by price ascending: %s"%pr)
s,r=own.req("GET","/api/market/search?category=DATA_PROCESSING&sort=price_desc"); pr=[x["service"]["price"] for x in r["results"]]; ok(pr==sorted(pr,reverse=True),"sorted by price descending")
s,r=own.req("GET","/api/market/search?min=500&max=1000"); ok(r["results"] and all(500<=x["service"]["price"]<=1000 for x in r["results"]),"price range filter")
s,r=own.req("GET","/api/market/search?maxHours=12"); ok(r["results"] and all(x["service"]["turnaroundHours"]<=12 for x in r["results"]),"delivery time filter")
s,r=own.req("GET","/api/market/search?q=zzzznomatch"); ok(r["total"]==0 and len(r["related"])>=1,"no match gives related categories")
s,r=own.req("GET","/api/market/search?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E&sort=drop%20table&min=-5&max=abc"); ok(s==200,"hostile input is handled safely")
s,r=own.req("GET","/api/market/search?q="+"x"*5000); ok(s==200 and len(r["params"]["q"])<=80,"query length is capped")
ok(own.req("GET","/api/market/search")[1]["results"] and all(x["mine"] is False for x in own.req("GET","/api/market/search")[1]["results"]),"buyer results are not marked mine")
s,r=ven.req("GET","/api/market/search?q=pricey"); ok(any(x["mine"] for x in r["results"]),"seller sees own listing marked yours")

# searches become anonymous demand signals, only shown past the privacy floor
phrase="zxqv "+uuid.uuid4().hex[:8]+" phrase"
for i in range(2): own.req("GET","/api/market/search?q="+phrase.replace(" ","+"))
s,d=ven.req("GET","/api/market/insights"); ok(all(x["query"]!=phrase for x in d["searches"]),"2 searches: below the privacy floor, hidden")
own.req("GET","/api/market/search?q="+phrase.replace(" ","+"))
s,d=ven.req("GET","/api/market/insights"); ok(any(x["query"]==phrase and x["count"]==3 for x in d["searches"]),"3 searches: shown to sellers with a count")
ok("Buyer Co" not in json.dumps(d) and "0x" not in json.dumps(d["searches"]),"insights contain no buyer names or addresses")

# search rate limit
codes=[own.req("GET","/api/market/search?q=a%20b")[0] for _ in range(100)]
ok(429 in codes,"search is rate limited")
print("ALL INSIGHTS + SEARCH CHECKS PASSED")
