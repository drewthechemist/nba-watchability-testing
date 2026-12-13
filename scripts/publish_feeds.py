"""Publish only derived, fresh pregame and replay feeds; never deploy website.
Requires a dedicated backend URL and server-only service role credential.
"""
import os,json,urllib.request,urllib.parse
from datetime import datetime,timezone
from pathlib import Path
from math import isfinite
def stamp(v):
    d=datetime.fromisoformat(v.replace("Z","+00:00"))
    if d.tzinfo is None:raise ValueError("Timezone required")
    return d
def validate(kind,payload,now):
    at=stamp(payload["captured_at"])
    age=(now-at).total_seconds()
    if not -5<=age<=(86400 if kind=="pregame" else 172800):raise ValueError("Stale feed")
    allowed={"game_id","matchup","score","coverage_weight"}|({"tipoff","components","injury_notes","injury_observed_at"} if kind=="pregame" else {"date"})
    rows=payload["predictions"]
    if not isinstance(rows,list) or len(rows)>200:raise ValueError("Invalid rows")
    ids=set()
    for r in rows:
        if set(r)-allowed or type(r.get("game_id")) is not int or r["game_id"] in ids:raise ValueError("Unexpected row")
        ids.add(r["game_id"])
        if not isinstance(r.get("score"),(int,float)) or not isfinite(r["score"]) or not 0<=r["score"]<=100:raise ValueError("Invalid rating")
        if not isinstance(r.get("matchup"),str) or not __import__("re").fullmatch(r"[A-Z]{2,4} @ [A-Z]{2,4}",r["matchup"]):raise ValueError("Invalid matchup")
        if kind=="pregame" and stamp(r["tipoff"])<=at:raise ValueError("Post-tip prediction")
    if len(json.dumps(payload).encode())>=250000:raise ValueError("Oversize")
    return at
def publish(kind,payload,base,key):
    at=validate(kind,payload,datetime.now(timezone.utc))
    # A conditional update cannot replace a newer snapshot. Initial insert ignores conflicts.
    url=base+"/rest/v1/hoop_feed"
    headers={"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json","Prefer":"resolution=ignore-duplicates,return=minimal"}
    body={"kind":kind,"observed_at":at.isoformat(),"payload":payload}
    def send(method,target,data):
        req=urllib.request.Request(target,data=json.dumps(data).encode(),headers=headers,method=method)
        with urllib.request.urlopen(req,timeout=15) as r:return r.status
    send("POST",url+"?on_conflict=kind",body)
    query=urllib.parse.urlencode({"kind":"eq."+kind,"observed_at":"lt."+at.isoformat()})
    send("PATCH",url+"?"+query,{"observed_at":at.isoformat(),"payload":payload})
    print(kind+": publication request succeeded (newer existing rows preserved)")
if __name__=="__main__":
    base=os.environ["HOOP_SUPABASE_URL"].rstrip("/")
    key=os.environ["HOOP_SERVICE_ROLE_KEY"]
    if not __import__("re").fullmatch(r"https://[a-z0-9]+\.supabase\.co",base) or not key:raise SystemExit("Dedicated backend configuration required")
    root=Path("archive")
    feeds=[("pregame",json.loads((root/"latest.json").read_text())),("replay",json.loads((root/"replays.json").read_text()))]
    for kind,payload in feeds:validate(kind,payload,datetime.now(timezone.utc))
    for kind,payload in feeds:publish(kind,payload,base,key)
