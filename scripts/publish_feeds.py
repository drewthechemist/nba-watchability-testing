"""Publish only derived, fresh pregame and replay feeds; never deploy website.
Uses the dedicated authenticated feed gateway; no database administrator key.
"""
import os,json,urllib.request,urllib.parse,re,time
from datetime import datetime,timezone,date,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from math import isfinite
from star_power_formula import LEGACY, PREMIUM, contribution, component
def stamp(v):
    d=datetime.fromisoformat(v.replace("Z","+00:00"))
    if d.tzinfo is None:raise ValueError("Timezone required")
    return d
def validate_attribution(r,model=LEGACY):
    if model not in (LEGACY,PREMIUM):raise ValueError('Unknown scoring model')
    a=r.get("star_attribution")
    if a is None:return
    def num(x,lo,hi):return type(x) in (int,float) and isfinite(x) and lo<=x<=hi
    def fail():raise ValueError("Invalid star attribution")
    if not isinstance(a,dict) or set(a)!={"component_score","combined_rating_loss","players"}:fail()
    if not num(a["component_score"],0,100) or a["component_score"]!=r["components"].get("star_availability") or not num(a["combined_rating_loss"],0,100) or r["coverage_weight"]<20:fail()
    players=a["players"]
    if not isinstance(players,list) or len(players)!=4:fail()
    ids=set();teams=r["matchup"].split(" @ ")
    statuses={"not_listed":1,"available":1,"out":0,"injured":0,"questionable":.5,"doubtful":.15,"probable":.85}
    for p in players:
        if not isinstance(p,dict) or set(p)!={"player_id","name","team","status","production","availability_factor","weighted_production","marginal_rating_loss"}:fail()
        if type(p["player_id"]) is not int or not 0<p["player_id"]<2**53 or p["player_id"] in ids or p["team"] not in teams:fail()
        ids.add(p["player_id"])
        if not isinstance(p["name"],str) or not p["name"].strip() or len(p["name"])>100 or any(ord(c)<32 for c in p["name"]):fail()
        if not isinstance(p["status"],str) or p["status"] not in statuses or not num(p["availability_factor"],0,1) or p["availability_factor"]!=statuses[p["status"]]:fail()
        if not num(p["production"],-200,200) or not num(p["weighted_production"],-200,800) or abs(p["weighted_production"]-contribution(p["production"],model)*p["availability_factor"])>.0004 or not num(p["marginal_rating_loss"],0,100):fail()
    if len(set(teams))!=2 or any(sum(p["team"]==t for p in players)!=2 for t in teams):fail()
    clamp=lambda x:max(0,min(100,x))
    raw=sum(contribution(p["production"],model)*p["availability_factor"] for p in players)
    current=component(raw,model)
    if abs(current-a["component_score"])>.051:fail()
    scale=20/r["coverage_weight"]
    if abs(a["combined_rating_loss"]-max(0,component(sum(contribution(p["production"],model) for p in players),model)-current)*scale)>.011:fail()
    for p in players:
        expected=max(0,component(raw+contribution(p["production"],model)*(1-p["availability_factor"]),model)-current)*scale
        if abs(p["marginal_rating_loss"]-expected)>.011:fail()
def validate(kind,payload,now,injury_refresh=False):
    if kind not in ("pregame","replay"):raise ValueError("Invalid feed kind")
    common={"schema","captured_at","model","predictions"}
    expected=common|({"date","complete_remaining_slate"} if kind=="pregame" else set())
    if not isinstance(payload,dict) or set(payload)!=expected or type(payload["schema"]) is not int or payload["schema"]!=1:raise ValueError("Invalid feed envelope")
    if payload["model"] not in ((LEGACY,PREMIUM) if kind=="pregame" else ("replay-v0.1",)):raise ValueError("Unapproved model")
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
        if not isinstance(r,dict) or (set(r)!=allowed and not (kind=="pregame" and set(r)==allowed|{"star_attribution"})) or type(r.get("game_id")) is not int or r["game_id"]<=0 or r["game_id"] in ids:raise ValueError("Unexpected row")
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
            validate_attribution(r,payload["model"])
            observed=stamp(r["injury_observed_at"])
            if observed>(min(now+timedelta(seconds=5),stamp(r["tipoff"])-timedelta(microseconds=1)) if injury_refresh else at):raise ValueError("Future injury observation")
            notes=r["injury_notes"]
            if not isinstance(notes,list) or len(notes)>4:raise ValueError("Invalid injury notes")
            for n in notes:
                if not isinstance(n,dict) or set(n)!={"name","team","status","source","observed_at","game_specific"} or n["game_specific"] is not False or n["source"]!="BALLDONTLIE injury feed" or n["status"] not in ("out","questionable","doubtful","probable","injured") or n["team"] not in r["matchup"].split(" @ ") or not isinstance(n["name"],str) or not 1<=len(n["name"])<=100 or any(ord(c)<32 for c in n["name"]) or stamp(n["observed_at"])!=observed:raise ValueError("Invalid injury note")
    if len(json.dumps(payload,allow_nan=False).encode())>=250000:raise ValueError("Oversize")
    return at
GATEWAY="https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/feed-publisher"
def submit(pair,expected=200,secret=None):
    key=os.environ["HOOP_ANON_JWT"]
    secret=os.environ["HOOP_PUBLISH_SECRET"] if secret is None else secret
    if not key or not secret:raise SystemExit("Missing gateway credentials")
    req=urllib.request.Request(GATEWAY,data=json.dumps(pair,allow_nan=False).encode(),headers={"apikey":key,"Authorization":"Bearer "+key,"x-publish-secret":secret,"Content-Type":"application/json"},method="POST")
    # Retrying is safe only for explicitly read-only validation requests.
    attempts=3 if pair.get("dry_run") is True else 1
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req,timeout=25) as r:status=r.status; body=json.load(r)
        except urllib.error.HTTPError as e:
            status=e.code;body={}
        except (TimeoutError,urllib.error.URLError) as exc:
            if attempt+1==attempts:raise
            print(f"Dry-run transport failure ({type(exc).__name__}); retry {attempt+2}/{attempts}",flush=True)
            time.sleep(2**attempt)
            continue
        if status==expected:return body
        if status in (502,503,504) and attempt+1<attempts:
            print(f"Dry-run gateway HTTP {status}; retry {attempt+2}/{attempts}",flush=True)
            time.sleep(2**attempt)
            continue
        raise RuntimeError(f"Gateway returned HTTP {status}; expected {expected}")
def smoke():
    now=datetime.now(timezone.utc)
    at=now.isoformat()
    eastern=now.astimezone(ZoneInfo("America/New_York")).date()
    # Synthetic empty feeds only; every request is explicitly dry run.
    pair={"dry_run":True,"pregame":{"schema":1,"date":str(eastern),"captured_at":at,"model":"v0.4","complete_remaining_slate":False,"predictions":[]},"replay":{"schema":1,"captured_at":at,"model":"replay-v0.1","predictions":[]}}
    submit(pair,401,secret="intentionally-invalid-smoke-test")
    print("PASS: invalid publishing credential rejected")
    result=submit(pair)
    if result!={"status":"validated","pregame":0,"replay":0}:raise RuntimeError("Unexpected dry-run response")
    print("PASS: authenticated hosted dry run")
    submit({**pair,"live":{}},400)
    print("PASS: unexpected feed rejected")
    # A synthetic attributed matchup is never submitted with dry_run=False.
    from copy import deepcopy
    from star_attribution import explain
    tip=min(now+timedelta(minutes=30),datetime.combine(eastern+timedelta(days=1),datetime.min.time(),tzinfo=ZoneInfo("America/New_York"))-timedelta(seconds=1))
    if tip<=now:raise RuntimeError("Run attributed smoke before end of Eastern service day")
    roster={i:{"first_name":"Synthetic","last_name":str(i),"team":{"abbreviation":"BOS" if i<=2 else "NYK"}} for i in range(1,5)}
    a=explain([(30,0,1),(20,1,2),(25,1,3),(15,1,4)],roster,{1:"out"},"BOS @ NYK",100)
    row={"game_id":1,"matchup":"BOS @ NYK","score":62,"coverage_weight":100,"tipoff":tip.isoformat(),"components":{"competitive":80,"quality":70,"form":50,"close_tendency":50,"star_availability":a["component_score"],"market_competitiveness":70,"pace_proxy":60},"injury_notes":[],"injury_observed_at":at,"star_attribution":a}
    attributed=deepcopy(pair)
    attributed["pregame"]["complete_remaining_slate"]=True
    attributed["pregame"]["predictions"]=[row]
    validate("pregame",attributed["pregame"],now)
    assert submit(attributed)=={"status":"validated","pregame":1,"replay":0}
    print("PASS: hosted attribution dry run")
    for key,value in [("team","LAL"),("marginal_rating_loss",99),("status","confirmed")]:
        bad=deepcopy(attributed)
        bad["pregame"]["predictions"][0]["star_attribution"]["players"][0][key]=value
        submit(bad,400)
    print("PASS: hosted invalid team, penalty and availability rejected")
    legacy=deepcopy(attributed);del legacy["pregame"]["predictions"][0]["star_attribution"]
    assert submit(legacy)=={"status":"validated","pregame":1,"replay":0}
    print("PASS: hosted legacy prediction remains accepted")
    spoiler=deepcopy(attributed)
    spoiler["replay"]["predictions"]=[{"game_id":2,"matchup":"BOS @ NYK","date":str(eastern-timedelta(days=1)),"score":70,"coverage_weight":100,"star_attribution":a}]
    submit(spoiler,400)
    print("PASS: hosted replay attribution rejected")

if __name__=="__main__":
    import sys
    if sys.argv[1:]==["--smoke"]:
        smoke()
    else:
        root=Path("archive")
        pair={"dry_run":os.environ.get("HOOP_PUBLISH_WRITES")!="true","pregame":json.loads((root/"latest.json").read_text()),"replay":json.loads((root/"replays.json").read_text())}
        now=datetime.now(timezone.utc)
        for kind in ("pregame","replay"):validate(kind,pair[kind],now)
        if stamp(pair["pregame"]["captured_at"])!=stamp(pair["replay"]["captured_at"]):raise ValueError("Mismatched snapshots")
        result=submit(pair)
        if result.get("status")!=("validated" if pair["dry_run"] else "published"):raise RuntimeError("Unexpected gateway response")
        print("Gateway "+result["status"]+" successfully")
