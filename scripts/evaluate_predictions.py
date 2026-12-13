"""Evaluate frozen pre-tip snapshots against final game records.
No API calls; the caller supplies the game feed. No raw player/odds data persisted.
"""
import json
from datetime import datetime
from collections import defaultdict
from statistics import mean
from math import isfinite

def stamp(value):
    d=datetime.fromisoformat(value.replace("Z","+00:00"))
    if d.tzinfo is None: raise ValueError("timezone required")
    return d

def evaluate(snapshots, games):
    # Derive a paired challenger snapshot only when every game has its score.
    expanded=[]
    for s in snapshots:
        expanded.append(s)
        rows=s.get('predictions',[])
        if s.get('challenger_model') and rows and all(isinstance(r.get('challenger_score'),(int,float)) and isfinite(r['challenger_score']) and 0<=r['challenger_score']<=100 for r in rows):
            expanded.append({**s,'model':s['challenger_model'],'benchmark':s['model'],'predictions':[{**r,'score':r['challenger_score'],'benchmark_score':r['score']} for r in rows]})
    snapshots=expanded
    finals={g["id"]:g for g in games if g.get("status")=="Final" and not g.get("postponed") and isinstance(g.get("home_team_score"),int) and isinstance(g.get("visitor_team_score"),int) and min(g["home_team_score"],g["visitor_team_score"])>0}
    chosen={}
    for s in sorted(snapshots,key=lambda x:stamp(x["captured_at"])):
        if not s.get("complete_remaining_slate") or len(s["predictions"])<2: continue
        rows=s["predictions"]
        if len({r["game_id"] for r in rows})!=len(rows) or len(rows)!=s["expected_remaining_games"]: continue
        if any(stamp(r["tipoff"])<=stamp(s["captured_at"]) for r in rows): continue
        # First complete eligible snapshot per day/model; never choose after results.
        chosen.setdefault((s["date"],s["model"],s["benchmark"]),s)
    groups=defaultdict(list); pending=0
    for (_,model,benchmark),s in chosen.items():
        rows=s["predictions"]
        if any(r["game_id"] not in finals for r in rows):
            pending+=1; continue
        margins={r["game_id"]:abs(finals[r["game_id"]]["home_team_score"]-finals[r["game_id"]]["visitor_team_score"]) for r in rows}
        a=max(rows,key=lambda r:(r["score"],-r["game_id"]))
        b=max(rows,key=lambda r:(r["benchmark_score"],-r["game_id"]))
        m=list(margins.values())
        groups[(model,benchmark)].append({"date":s["date"],"games":len(m),"model_margin":margins[a["game_id"]],"benchmark_margin":margins[b["game_id"]],"random_margin":mean(m),"model_close":int(margins[a["game_id"]]<=5),"benchmark_close":int(margins[b["game_id"]]<=5),"random_close":mean(x<=5 for x in m)})
    comparisons=[]
    for (model,benchmark),days in sorted(groups.items()):
        comparisons.append({"model":model,"benchmark":benchmark,"evaluated_slates":len(days),"metrics":{k:round(mean(d[k] for d in days),4) for k in ("model_margin","benchmark_margin","random_margin","model_close","benchmark_close","random_close")},"days":days})
    return {"schema":1,"pending_slates":pending,"comparisons":comparisons,"limitations":"First eligible complete remaining slate per day/model, not necessarily full daily slate. Final margin is a competitiveness proxy, not enjoyment. No statistical superiority claim."}

if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def test_matched(self):
            s={"date":"2026-12-12","model":"v0.4","benchmark":"blend","captured_at":"2026-12-12T12:00:00-05:00","complete_remaining_slate":True,"expected_remaining_games":2,"predictions":[{"game_id":1,"tipoff":"2026-12-12T19:00:00-05:00","score":80,"benchmark_score":60},{"game_id":2,"tipoff":"2026-12-12T19:00:00-05:00","score":60,"benchmark_score":80}]}
            games=[{"id":i,"status":"Final","home_team_score":100,"visitor_team_score":v} for i,v in [(1,98),(2,80)]]
            r=evaluate([s,s],games)["comparisons"][0]
            self.assertEqual(r["evaluated_slates"],1)
            self.assertEqual(r["metrics"]["model_margin"],2)
            self.assertEqual(r["metrics"]["benchmark_margin"],20)
            self.assertEqual(r["metrics"]["random_close"],.5)
            self.assertEqual(evaluate([s],games[:1])["pending_slates"],1)
            s["challenger_model"]="v0.5-availability"
            s["predictions"][0]["challenger_score"]=50
            s["predictions"][1]["challenger_score"]=90
            pair=next(r for r in evaluate([s],games)["comparisons"] if r["model"]=="v0.5-availability")
            self.assertEqual(pair["benchmark"],"v0.4")
            self.assertEqual(pair["metrics"]["model_margin"],20)
            self.assertEqual(pair["metrics"]["benchmark_margin"],2)
            del s["predictions"][1]["challenger_score"]
            self.assertEqual(len(evaluate([s],games)["comparisons"]),1)
            s["captured_at"]=s["predictions"][0]["tipoff"]
            self.assertEqual(evaluate([s],games)["comparisons"],[])
    unittest.main()
