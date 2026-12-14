"""Frozen Star Power challenger; read-only archive comparisons, never publish."""
import json,sys,math,unittest
from pathlib import Path
from statistics import median,mean
from collections import defaultdict
from datetime import date
from star_power_v2 import total
from star_power_hybrid import normalize
from publish_feeds import stamp,validate_attribution
from star_attribution import explain
CONFIG=Path(__file__).resolve().parents[1]/"research/star-power-v2-candidate.json"
# Freeze date excluded entirely to avoid overlap with previously inspected data.
FIRST_DATE=date(2026,12,15)
def load_candidate():
    c=json.loads(CONFIG.read_text())
    if (c["schema"],c["status"],c["exponent"],c["reference"],c["knee"],c["scale"],c["component_weight"])!=(1,"experimental_frozen_candidate",1.7,30,90,1.5673282791386365,20):
        raise ValueError("Frozen candidate changed")
    return c
def compare_row(r,c):
    validate_attribution(r)
    if not r.get("star_attribution"):return None
    old=r["components"]["star_availability"]
    p=[(x["production"],x["availability_factor"],x["player_id"]) for x in r["star_attribution"]["players"]]
    score=lambda rows:normalize(total(rows,c["exponent"]),c["scale"],c["knee"])
    new=score(p)
    full=score([(v,1,i) for v,f,i in p])
    w=20/r["coverage_weight"]
    delta=(new-old)*w
    return {"game_id":r["game_id"],"matchup":r["matchup"],"legacy_component":old,"candidate_component":round(new,4),"legacy_rating":r["score"],"candidate_rating":round(max(0,min(100,r["score"]+delta)),4),"rating_delta":round(delta,4),"legacy_combined_injury_loss":r["star_attribution"]["combined_rating_loss"],"candidate_combined_injury_loss":round((full-new)*w,4),"players":[{"id":i,"candidate_marginal_loss":round((score([(v,1 if j==i else f,j) for v,f,j in p])-new)*w,4)} for _,_,i in p]}
def report(snapshots):
    c=load_candidate(); seen=set(); rows=[]; excluded=0
    for s in sorted(snapshots,key=lambda a:stamp(a["captured_at"])):
        if s.get("model")!="v0.4" or s.get("complete_remaining_slate") is not True:continue
        d=date.fromisoformat(s["date"])
        for r in s["predictions"]:
            if stamp(r["tipoff"])<=stamp(s["captured_at"]):continue
            if r["game_id"] in seen or not r.get("star_attribution"):continue
            result=compare_row(r,c)
            seen.add(r["game_id"])
            if d<FIRST_DATE:excluded+=1;continue
            rows.append({"date":s["date"],"captured_at":s["captured_at"],**result})
    dates=sorted({r["date"] for r in rows})
    groups=defaultdict(list)
    for r in rows:groups[r["date"]].append(r)
    # Games may come from different snapshots; only compare within identical capture.
    pairs=reversals=0
    for group in groups.values():
        for i,a in enumerate(group):
            for b in group[i+1:]:
                if a["captured_at"]!=b["captured_at"]:continue
                x=a["legacy_rating"]-b["legacy_rating"];y=a["candidate_rating"]-b["candidate_rating"]
                if x*y==0:continue
                pairs+=1;reversals+=x*y<0
    return {"status":"sample_ready_for_review" if len(rows)>=60 and len(dates)>=10 else "collecting","first_eligible_date":str(FIRST_DATE),"games":len(rows),"dates":dates,"excluded_pre_freeze_games":excluded,"mean_absolute_rating_delta":mean(abs(r["rating_delta"]) for r in rows) if rows else None,"rank_pairs":pairs,"rank_reversals":reversals,"rows":rows,"limitations":"Rounded archived inputs; approximate total rating; prospective score comparison, not proof of watchability or final acceptance."}
class Tests(unittest.TestCase):
    def fixture(self):
        p=[(42,0,1),(29,1,2),(35,1,3),(24,1,4)]
        roster={i:{"first_name":"Example","last_name":str(i),"team":{"abbreviation":"ABC" if i<=2 else "DEF"}} for i in range(1,5)}
        a=explain(p,roster,{1:"out"},"ABC @ DEF",100)
        return {"game_id":1,"matchup":"ABC @ DEF","tipoff":"2026-12-15T23:00:00Z","score":75,"coverage_weight":100,"components":{"star_availability":a["component_score"]},"star_attribution":a}
    def test_comparison(self):
        r=self.fixture(); before=json.dumps(r,sort_keys=True); v=compare_row(r,load_candidate())
        self.assertEqual(before,json.dumps(r,sort_keys=True))
        self.assertGreater(v["candidate_combined_injury_loss"],0)
        self.assertAlmostEqual(v["candidate_rating"],75+v["rating_delta"],places=3)
    def test_invalid_attribution(self):
        r=self.fixture();r["components"]["star_availability"]=0
        with self.assertRaises(ValueError):compare_row(r,load_candidate())
    def test_cutoff_and_dedup(self):
        r=self.fixture()
        s={"model":"v0.4","complete_remaining_slate":True,"date":"2026-12-15","captured_at":"2026-12-15T18:00:00Z","predictions":[r]}
        old={**s,"date":"2026-12-14","captured_at":"2026-12-14T18:00:00Z","predictions":[{**r,"game_id":2}]}
        result=report([s,s,old]);self.assertEqual(result["games"],1);self.assertEqual(result["excluded_pre_freeze_games"],1);self.assertEqual(result["status"],"collecting")
    def test_empty(self):
        self.assertEqual(report([])["games"],0)
if __name__=="__main__":
    if sys.argv[1]=="--test":unittest.main(argv=[sys.argv[0]])
    else:print(json.dumps(report([json.loads(p.read_text()) for p in sorted(Path(sys.argv[1]).glob("*.json"))]),indent=2,allow_nan=False))
