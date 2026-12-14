"""Chronological, game-deduplicated calibration and holdout diagnostics.
Uses existing snapshots only. No claims of predictive improvement from rating distributions."""
import json,sys,math
from pathlib import Path
from statistics import median,mean
from collections import defaultdict
from datetime import datetime
from star_power_v2 import EXPONENTS,calibrate,evaluate,legacy
from publish_feeds import stamp,validate_attribution

def sample(snapshots):
    games={}
    for s in sorted(snapshots,key=lambda x:stamp(x["captured_at"])):
        if s.get("model")!="v0.4" or s.get("complete_remaining_slate") is not True:continue
        captured=stamp(s["captured_at"])
        for r in s["predictions"]:
            if not r.get("star_attribution") or stamp(r["tipoff"])<=captured:continue
            if r["game_id"] in games:continue
            validate_attribution(r)
            p=[(x["production"],x["availability_factor"],x["player_id"]) for x in r["star_attribution"]["players"]]
            games[r["game_id"]]={"id":r["game_id"],"date":s["date"],"players":p,"coverage":r["coverage_weight"],"score":r["score"]}
    return list(games.values())

def report(snapshots):
    rows=sample(snapshots)
    dates=sorted({r["date"] for r in rows})
    result={"eligible_games":len(rows),"dates":dates,"status":"insufficient_sample","models":[],"limitations":"Distribution diagnostics only; no observed enjoyment labels. Rounded archived production values; first eligible snapshot per game."}
    # Prespecified minimum; no tuning on the holdout dates.
    if len(dates)<10 or len(rows)<60:return result
    split=max(1,int(len(dates)*.7))
    training=[r for r in rows if r["date"] in dates[:split]]
    testing=[r for r in rows if r["date"] in dates[split:]]
    if len(training)<40 or len(testing)<15:return result
    result.update(status="diagnostics_ready",training_games=len(training),holdout_games=len(testing),training_dates=dates[:split],holdout_dates=dates[split:])
    for e in EXPONENTS:
        try:k=calibrate([r["players"] for r in training],e)
        except ValueError:
            result["models"].append({"exponent":e,"status":"degenerate_training_distribution"});continue
        values=[evaluate(r["players"],e,k,r["coverage"]) for r in testing]
        scores=[v["component"] for v in values];old=[v["legacy_component"] for v in values]
        deltas=[v["overall_delta"] for v in values]
        # Compare rankings within the same slate only.
        bydate=defaultdict(list)
        for r,d in zip(testing,deltas):bydate[r["date"]].append((r["id"],r["score"],max(0,min(100,r["score"]+d))))
        reversals=pairs=0
        for slate in bydate.values():
            for i,(_,a,b) in enumerate(slate):
                for _,c,d in slate[i+1:]:
                    if a==c or b==d:continue
                    pairs+=1;reversals+=(a-c)*(b-d)<0
        result["models"].append({"exponent":e,"scale":k,"median_component":median(scores),"legacy_median_component":median(old),"mean_absolute_overall_delta":mean(map(abs,deltas)),"max_absolute_overall_delta":max(map(abs,deltas)),"legacy_at_100":sum(v>=100 for v in old),"challenger_at_95_or_above":sum(v>=95 for v in scores),"legacy_at_95_or_above":sum(v>=95 for v in old),"rank_reversals":reversals,"comparable_pairs":pairs})
    return result
if __name__=="__main__":
    root=Path(sys.argv[1])
    snapshots=[json.loads(p.read_text()) for p in sorted(root.glob("*.json"))]
    print(json.dumps(report(snapshots),indent=2,allow_nan=False))
