"""Reconstruct walk-forward player production from existing validated season cache.
Research only: historical roster inferred from last observed team; no retrospective
injury statuses. Never use same-day or future box scores for a pregame estimate.
"""
from collections import defaultdict
from datetime import date
from statistics import mean
import json
from pathlib import Path
from star_power_v2 import EXPONENTS,calibrate,evaluate,legacy
def reconstruct(cache,min_games=5):
    rows=cache["rows"]
    if cache["version"]!=1:raise ValueError("Unsupported cache")
    days=defaultdict(list); seen=set()
    for r in rows:
        day=r["game"]["date"]; date.fromisoformat(day)
        gid=r["game"]["id"]; pid=r["player"]["id"]; tid=r["team"]["id"]
        key=(gid,pid,tid)
        if key in seen:raise ValueError("Duplicate cached stat")
        seen.add(key);days[day].append(r)
    history=defaultdict(list); last_team={}; result=[]
    for day,rs in sorted(days.items()):
        teams=defaultdict(list)
        for pid,values in history.items():
            if len(values)>=min_games:teams[last_team[pid]].append((mean(values),1,pid))
        games=defaultdict(set)
        for r in rs:games[r["game"]["id"]].add(r["team"]["id"])
        for gid,tids in sorted(games.items()):
            if len(tids)!=2:continue
            a,b=sorted(tids)
            if min(len(teams[a]),len(teams[b]))<2:continue
            players=sorted(teams[a],key=lambda p:(-p[0],p[2]))[:2]+sorted(teams[b],key=lambda p:(-p[0],p[2]))[:2]
            result.append({"game_id":gid,"date":day,"players":players})
        # Only now incorporate that day's observations.
        for r in rs:
            if r.get("min") in (None,"0","00:00","0:00"):continue
            vals=[r.get(k) for k in ("pts","reb","ast","stl","blk","turnover")]
            if not all(type(v) in (float,int) for v in vals):continue
            p,reb,a,s,b,t=vals; pid=r["player"]["id"]
            history[pid].append(p+.7*reb+1.2*a+1.5*s+1.5*b-t)
            last_team[pid]=r["team"]["id"]
    return result
def diagnostics(rows):
    from statistics import median,mean
    days=sorted({r["date"] for r in rows})
    out={"status":"insufficient_sample","games":len(rows),"dates":len(days),"models":[],"limitations":"Full-availability scenario only; inferred historical rosters, no historical injury reports, no entertainment labels."}
    if len(days)<10 or len(rows)<60:return out
    split=int(len(days)*.7); training=[r for r in rows if r["date"] in days[:split]]; holdout=[r for r in rows if r["date"] in days[split:]]
    if len(training)<40 or len(holdout)<15:return out
    out.update(status="diagnostics_ready",training_games=len(training),holdout_games=len(holdout),training_through=days[split-1],holdout_from=days[split])
    for e in EXPONENTS:
        try:k=calibrate([r["players"] for r in training],e)
        except ValueError:
            out["models"].append({"exponent":e,"status":"degenerate_training_distribution"});continue
        vs=[evaluate(r["players"],e,k) for r in holdout]
        out["models"].append({"exponent":e,"scale":k,"median":median(v["component"] for v in vs),"legacy_median":median(v["legacy_component"] for v in vs),"mean_absolute_overall_delta":mean(abs(v["overall_delta"]) for v in vs),"legacy_at_100":sum(v["legacy_component"]>=100 for v in vs),"challenger_at_95":sum(v["component"]>=95 for v in vs)})
    return out
if __name__=="__main__":
    import sys
    p=Path(sys.argv[1])
    print(json.dumps(diagnostics(reconstruct(json.loads(p.read_text()))),indent=2,allow_nan=False))
