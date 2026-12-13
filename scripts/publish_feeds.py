"""Publish only derived, fresh pregame and replay feeds; never deploy website.
Requires a dedicated backend URL and server-only service role credential.
"""
import os,json,urllib.request,urllib.parse,re
from datetime import datetime,timezone,date,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from math import isfinite
def stamp(v):
    d=datetime.fromisoformat(v.replace("Z","+00:00"))
    if d.tzinfo is None:raise ValueError("Timezone required")
    return d
def validate(kind,payload,now):
    if kind not in ("pregame","replay"):raise ValueError("Invalid feed kind")
    common={"schema","captured_at","model","predictions"}
    expected=common|({"date","complete_remaining_slate"} if kind=="pregame" else set())
    if not isinstance(payload,dict) or set(payload)!=expected or type(payload["schema"]) is not int or payload["schema"]!=1:raise ValueError("Invalid feed envelope")
    if payload["model"]!=("v0.4" if kind=="pregame" else "replay-v0.1"):raise ValueError("Unapproved model")
    at=stamp(payload["captured_at"])
    eastern=at.astimezone(ZoneInfo("America/New_York")).date()
    if kind=="pregame" and (payload["date"]!=str(eastern) or eastern!=now.astimezone(ZoneInfo("America/New_York")).date() or type(payload["complete_remaining_slate"]) is not bool):raise ValueError("Invalid pregame slate")
    if kind=="pregame" and payload["predictions"] and not payload["complete_remaining_slate"]:raise ValueError("Incomplete slate")
    age=(now-at).total_seconds()
    if not -5<=age<=(86400 if kind=="pregame" else 172800):raise ValueError("Stale feed")
    allowed={"game_id","matchup","score","coverage_weight"}|({"tipoff","components","injury_notes","injury_observed_at"} if kind=="pregame" else {"date"})
    rows=payload["predictions"]
    if not isinstance(rows,list) or len(rows)>200:raise ValueError("Invalid rows")
    ids=set()
    for r in rows:
        if not isinstance(r,dict) or set(r)!=allowed or type(r.get("game_id")) is not int or r["game_id"]<=0 or r["game_id"] in ids:raise ValueError("Unexpected row")
        ids.add(r["game_id"])
        if type(r.get("score")) not in (int,float) or not isfinite(r["score"]) or not 0<=r["score"]<=100:raise ValueError("Invalid rating")
        if not isinstance(r.get("matchup"),str) or not __import__("re").fullmatch(r"[A-Z]{2,4} @ [A-Z]{2,4}",r["matchup"]):raise ValueError("Invalid matchup")
        if type(r["coverage_weight"]) is not int or not 1<=r["coverage_weight"]<=100:raise ValueError("Invalid coverage")
        if kind=="replay":
            if not eastern-timedelta(days=7)<=date.fromisoformat(r["date"])<eastern:raise ValueError("Invalid replay date")
        else:
            if stamp(r["tipoff"])<=at:raise ValueError("Post-tip prediction")
            fields={"competitive","quality","form","close_tendency","market_competitiveness","star_availability","pace_proxy"}
            components=r["components"]
            if not isinstance(components,dict) or not {"competitive","quality","form","close_tendency"}<=set(components) or set(components)-fields or any(type(v) not in (int,float) or not isfinite(v) or not 0<=v<=100 for v in components.values()):raise ValueError("Invalid components")
            observed=stamp(r["injury_observed_at"])
            if observed>at:raise ValueError("Future injury observation")
            notes=r["injury_notes"]
            if not isinstance(notes,list) or len(notes)>4:raise ValueError("Invalid injury notes")
            for n in notes:
                if not isinstance(n,dict) or set(n)!={"name","team","status","source","observed_at","game_specific"} or n["game_specific"] is not False or n["source"]!="BALLDONTLIE injury feed" or n["status"] not in ("out","questionable","doubtful","probable","injured") or n["team"] not in r["matchup"].split(" @ ") or not isinstance(n["name"],str) or not 1<=len(n["name"])<=100 or any(ord(c)<32 for c in n["name"]) or stamp(n["observed_at"])!=observed:raise ValueError("Invalid injury note")
    if len(json.dumps(payload,allow_nan=False).encode())>=250000:raise ValueError("Oversize")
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
    if base!="https://icgtfxtfuhgcnwvldghv.supabase.co" or not key:raise SystemExit("Dedicated backend configuration required")
    root=Path("archive")
    feeds=[("pregame",json.loads((root/"latest.json").read_text())),("replay",json.loads((root/"replays.json").read_text()))]
    for kind,payload in feeds:validate(kind,payload,datetime.now(timezone.utc))
    for kind,payload in feeds:publish(kind,payload,base,key)
