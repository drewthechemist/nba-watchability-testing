"""Hosted admission check: uses two budget slots, never calls BALLDONTLIE."""
import json,os,time,urllib.request,urllib.error
from api_admission import URL,admit
key=os.environ["HOOP_ANON_JWT"]
secret=os.environ["HOOP_BUDGET_SECRET"]
assert key and len(secret)>=32,"Missing credentials"
def check(value,expected,data=None):
    req=urllib.request.Request(URL,method="POST",data=data,headers={"apikey":key,"Authorization":"Bearer "+key,"x-budget-secret":value})
    try:
        with urllib.request.urlopen(req,timeout=10) as r:
            status=r.status
            body=json.load(r)
    except urllib.error.HTTPError as e:
        status=e.code
        body={}
    assert status==expected,f"Unexpected HTTP status: {status}; expected {expected}"
    return body
check("intentionally-invalid-smoke-test",401)
print("PASS: invalid credential rejected")
check(secret,400,b"{}")
print("PASS: client-supplied arguments rejected")
admit()
start=time.monotonic()
print("PASS: authenticated admission")
body=check(secret,200)
assert body=={"admitted":False} and body["admitted"] is False,"Immediate repeat was not denied"
print("PASS: immediate repeat denied")
admit()
elapsed=time.monotonic()-start
assert elapsed>=10,f"Unexpectedly short admission interval: {elapsed:.2f}s"
print(f"PASS: second admission after {elapsed:.2f}s; no provider requests")
