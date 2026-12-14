"""Adaptive pregame injury refresh: pure scheduling and scoring, no live writes.
Use an immutable full-model baseline, not rounded scores from previous refreshes.
"""
from datetime import timedelta
from copy import deepcopy
from math import isfinite
from zoneinfo import ZoneInfo
from publish_feeds import stamp, validate, validate_attribution
from star_attribution import explain
from star_power_formula import LEGACY, score as star_score

WEIGHTS={"competitive":25,"quality":15,"form":5,"close_tendency":10,"market_competitiveness":20,"star_availability":20,"pace_proxy":5}
FACTORS={"not_listed":1,"available":1,"out":0,"injured":0,"questionable":.5,"doubtful":.15,"probable":.85}
MAX_PAGES=3

def interval(seconds):
    if seconds<=0:return None
    if seconds<=3600:return 900
    if seconds<=10800:return 1800
    if seconds<=21600:return 3600
    return 7200

def due(feed,now):
    validate("pregame",feed,now,injury_refresh=True)
    if not feed["complete_remaining_slate"]:return []
    return [r for r in feed["predictions"] if (seconds:=(stamp(r["tipoff"])-now).total_seconds())>0 and (now-stamp(r["injury_observed_at"])).total_seconds()>=interval(seconds)]

def make_baseline(row,factors,top,model=LEGACY):
    """Capture full precision inputs during the existing full-model calculation."""
    if set(factors)!=set(row["components"]) or sum(WEIGHTS[k] for k in factors)!=row["coverage_weight"]:raise ValueError("Coverage mismatch")
    if any(not isfinite(v) or not 0<=v<=100 for v in factors.values()):raise ValueError("Invalid factors")
    validate_attribution(row,model)
    if not row.get("star_attribution"):raise ValueError("Missing attribution")
    players={p["player_id"]:p for p in row["star_attribution"]["players"]}
    if len(top)!=4 or {pid for _,_,pid in top}!=set(players):raise ValueError("Invalid baseline identities")
    if any(not isfinite(v) or abs(v-players[pid]["production"])>.000051 or f!=players[pid]["availability_factor"] for v,f,pid in top):raise ValueError("Invalid baseline production")
    expected=sum(factors[k]*WEIGHTS[k] for k in factors)/row["coverage_weight"]
    if round(expected,1)!=row["score"]:raise ValueError("Baseline score mismatch")
    return {"game_id":row["game_id"],"matchup":row["matchup"],"tipoff":row["tipoff"],"factors":dict(factors),"players":[{**players[pid],"production":v} for v,_,pid in top]}

def statuses(rows,expected):
    """Reject ambiguous targeted reports; absence is not confirmed availability."""
    found={}
    for row in rows:
        if not isinstance(row,dict):raise ValueError("Malformed injury report")
        p=row.get("player")
        if not isinstance(p,dict) or type(p.get("id")) is not int:raise ValueError("Malformed player identity")
        pid=p["id"]
        if pid not in expected:raise ValueError("Unexpected player")
        status=str(row.get("status") or "").strip().lower()
        if status not in FACTORS or status=="not_listed":raise ValueError("Unknown injury status")
        if pid in found and found[pid]!=status:raise ValueError("Conflicting injury status")
        found[pid]=status
    return found

def refresh_row(row,baseline,reported,observed,model=LEGACY):
    if any(row[k]!=baseline[k] for k in ("game_id","matchup","tipoff")):raise ValueError("Baseline identity mismatch")
    if observed<=stamp(row["injury_observed_at"]) or observed>=stamp(row["tipoff"]):raise ValueError("Observation order")
    validate_attribution(row,model)
    old={p["player_id"]:p for p in row["star_attribution"]["players"]}
    players=baseline["players"]
    if {p["player_id"] for p in players}!=set(old):raise ValueError("Changed roster")
    if any(p["team"]!=old[p["player_id"]]["team"] or p["name"]!=old[p["player_id"]]["name"] for p in players):raise ValueError("Changed identity")
    # Keep explicit prior adverse statuses when missing from later provider responses.
    # Do not relabel an unresolved report as fresh: hold the whole affected game.
    if any(p["status"] in ("out","injured","questionable","doubtful","probable") and pid not in reported for pid,p in old.items()):return None
    # A conflict with an unrelated report must not erase a separate note.
    if any(not any(n["name"]==p["name"] and n["team"]==p["team"] for p in players) for n in row["injury_notes"]):return None
    roster={};top=[];injury={}
    for p in players:
        pid=p["player_id"];status=reported.get(pid,"not_listed")
        if status!="not_listed":injury[pid]=status
        roster[pid]={"first_name":p["name"],"last_name":"", "team":{"abbreviation":p["team"]}}
        first,sep,last=p["name"].rpartition(" ")
        if not sep or not first or not last:raise ValueError("Invalid name")
        roster[pid].update(first_name=first,last_name=last)
        top.append((p["production"],FACTORS[status],pid))
    a=explain(top,roster,injury,row["matchup"],row["coverage_weight"],model)
    if a is None:raise ValueError("Attribution failed")
    factors=dict(baseline["factors"])
    if set(factors)!=set(row["components"]) or sum(WEIGHTS[k] for k in factors)!=row["coverage_weight"]:raise ValueError("Baseline coverage mismatch")
    if any(round(v,1)!=row["components"][k] for k,v in factors.items() if k!="star_availability"):raise ValueError("Baseline stale")
    factors["star_availability"]=star_score(top,model)
    result=deepcopy(row)
    result["score"]=round(sum(factors[k]*WEIGHTS[k] for k in factors)/row["coverage_weight"],1)
    result["components"]["star_availability"]=a["component_score"]
    result["star_attribution"]=a
    result["injury_observed_at"]=observed.isoformat()
    result["injury_notes"]=[{"name":p["name"],"team":p["team"],"status":p["status"],"source":"BALLDONTLIE injury feed","observed_at":observed.isoformat(),"game_specific":False} for p in a["players"] if p["status"] in ("out","injured","questionable","doubtful","probable")]
    validate_attribution(result,model)
    return result

def fetch_targeted(ids,fetch_page,admit):
    """Explicit bounded pages. Charge admission before every upstream call."""
    ids=set(ids)
    if not ids or len(ids)>60 or any(type(i) is not int or i<=0 for i in ids):raise ValueError("Invalid request IDs")
    rows=[];cursor=None;seen=set()
    for _ in range(MAX_PAGES):
        admit()
        page=fetch_page(sorted(ids),cursor)
        if not isinstance(page,dict) or not isinstance(page.get("data"),list) or not isinstance(page.get("meta"),dict):raise ValueError("Incomplete response")
        rows.extend(page["data"])
        cursor=page["meta"].get("next_cursor")
        if cursor is None:return statuses(rows,ids)
        if type(cursor) is not int or cursor in seen:raise ValueError("Invalid cursor")
        seen.add(cursor)
    raise ValueError("Pagination cap exceeded")
