"""Counterfactual injury sensitivity on independent cached-season games.
Not an estimate of actual injury probability or entertainment outcomes.
"""
import json,sys,unittest
from pathlib import Path
from statistics import median,mean
from collections import defaultdict
from reconstruct_star_history import reconstruct
from star_power_v2 import EXPONENTS,calibrate,evaluate,legacy
def percentile(values,q):
    a=sorted(values)
    i=(len(a)-1)*q
    lo=int(i)
    return a[lo]+(a[min(lo+1,len(a)-1)]-a[lo])*(i-lo)
def scenarios(rows):
    days=sorted({r["date"] for r in rows})
    if len(days)<10 or len(rows)<60:return {"status":"insufficient_sample"}
    split=int(len(days)*.7)
    train=[r for r in rows if r["date"] in days[:split]]
    test=[r for r in rows if r["date"] in days[split:]]
    if len(train)<40 or len(test)<15:return {"status":"insufficient_sample"}
    # Thresholds set on training sample only. Observations are player-game slots.
    values=[v for r in train for v,_,_ in r["players"]]
    elite=percentile(values,.9); ordinary=percentile(values,.5)
    result={"status":"diagnostics_ready","training_games":len(train),"holdout_games":len(test),"elite_threshold":elite,"ordinary_threshold":ordinary,"models":[],"limitations":"Hypothetical player absences, inferred rosters, no actual injury histories. Player-game slots repeat players; not independent samples."}
    for e in (None,*EXPONENTS):
        try:scale=calibrate([r["players"] for r in train],e) if e is not None else None
        except ValueError:
            result["models"].append({"exponent":e,"status":"degenerate_training_distribution"});continue
        def score(p):
            return legacy(p) if e is None else evaluate(p,e,scale)["component"]
        losses=defaultdict(list); fully=[]; two_absences=[]
        for r in test:
            p=r["players"]; full=score(p); fully.append(full)
            for value,_,pid in p:
                for status,factor in (("out",0),("questionable",.5)):
                    injured=[(v,factor if i==pid else f,i) for v,f,i in p]
                    bucket="elite" if value>=elite else "ordinary" if value<=ordinary else "middle"
                    losses[bucket+"_"+status].append((full-score(injured))*.2)
            ids={i for _,_,i in sorted(p,key=lambda x:(-x[0],x[2]))[:2]}
            two_absences.append((full-score([(v,0 if i in ids else f,i) for v,f,i in p]))*.2)
        result["models"].append({"exponent":e,"scale":scale,"full_score_p10":percentile(fully,.1),"full_score_p90":percentile(fully,.9),"mean_top_two_out_loss":mean(two_absences),"losses":{k:{"n":len(v),"mean":mean(v),"median":median(v)} for k,v in sorted(losses.items())}})
    return result
class Tests(unittest.TestCase):
    def test_percentile(self):
        self.assertAlmostEqual(percentile([10,20,30],.9),28)
    def test_insufficient(self):
        self.assertEqual(scenarios([])["status"],"insufficient_sample")
    def test_counterfactual(self):
        from datetime import date,timedelta
        rows=[{"date":str(date(2026,11,1)+timedelta(days=i)),"players":[(50,1,1),(35,1,2),(25,1,3),(15,1,4)]} for i in range(20) for _ in range(5)]
        r=scenarios(rows)
        self.assertEqual(r["holdout_games"],30)
        self.assertEqual(len(r["models"]),5)
        for m in r["models"]:
            a=m["losses"]
            self.assertGreater(a["elite_out"]["mean"],a["ordinary_out"]["mean"])
            self.assertGreater(a["elite_out"]["mean"],a["elite_questionable"]["mean"])
            self.assertGreater(m["mean_top_two_out_loss"],a["elite_out"]["mean"])
if __name__=="__main__":
    if len(sys.argv)==2 and sys.argv[1]=="--test":unittest.main(argv=[sys.argv[0]])
    else:print(json.dumps(scenarios(reconstruct(json.loads(Path(sys.argv[1]).read_text()))),indent=2,allow_nan=False))
