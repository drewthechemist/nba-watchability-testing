"""Research-only compatibility adapter: reuse legacy refresh safeguards and exact baseline.
Never return a publishable feed or mutate production model/validators."""
from copy import deepcopy
from math import isfinite
from adaptive_injuries import refresh_row,WEIGHTS,make_baseline
from star_power_v2 import total
from star_power_hybrid import normalize
from star_power_shadow import load_candidate

def score_exact(row,baseline,c):
    if any(row[k]!=baseline[k] for k in ("game_id","matchup","tipoff")):raise ValueError("Identity mismatch")
    old={p["player_id"]:p for p in row["star_attribution"]["players"]}
    ps=baseline["players"]
    if len(ps)!=4 or {p["player_id"] for p in ps}!=set(old):raise ValueError("Roster mismatch")
    if any(not isfinite(p["production"]) or abs(p["production"]-old[p["player_id"]]["production"])>.000051 for p in ps):raise ValueError("Production mismatch")
    factors=baseline["factors"]
    if set(factors)!=set(row["components"]) or sum(WEIGHTS[k] for k in factors)!=row["coverage_weight"]:raise ValueError("Coverage mismatch")
    if any(round(v,1)!=row["components"][k] for k,v in factors.items() if k!="star_availability"):raise ValueError("Changed nonstar component")
    p=[(x["production"],old[x["player_id"]]["availability_factor"],x["player_id"]) for x in ps]
    calc=lambda players:normalize(total(players,c["exponent"]),c["scale"],c["knee"])
    new=calc(p)
    fixed=sum(v*WEIGHTS[k] for k,v in factors.items() if k!="star_availability")
    w=row["coverage_weight"]
    full=calc([(v,1,i) for v,f,i in p])
    return {"research_only":True,"game_id":row["game_id"],"injury_observed_at":row["injury_observed_at"],"component":new,"overall":(fixed+20*new)/w,"combined_injury_loss":(full-new)*20/w,"marginal_losses":{pid:(calc([(v,1 if i==pid else f,i) for v,f,i in p])-new)*20/w for _,_,pid in p}}

def compare_refresh(row,baseline,reported,observed):
    c=load_candidate()
    updated=refresh_row(row,baseline,reported,observed)
    if updated is None:return None
    return {"research_only":True,"before":score_exact(row,baseline,c),"after":score_exact(updated,baseline,c),"legacy_before":row["score"],"legacy_after":updated["score"]}

if __name__=="__main__":
    import unittest
    from datetime import datetime,timezone
    from star_attribution import explain
    class Test(unittest.TestCase):
        def setUp(self):
            self.top=[(42.123456,0,1),(29.23456,1,2),(35.34567,1,3),(24.45678,1,4)]
            roster={i:{"first_name":"Example","last_name":str(i),"team":{"abbreviation":"ABC" if i<=2 else "DEF"}} for i in range(1,5)}
            a=explain(self.top,roster,{1:"out"},"ABC @ DEF",100)
            self.f={k:75.12345 for k in WEIGHTS}
            self.f["star_availability"]=sum(v*f for v,f,i in self.top)/1.5
            self.r={"game_id":1,"matchup":"ABC @ DEF","tipoff":"2026-12-15T23:00:00Z","injury_observed_at":"2026-12-15T18:00:00Z","injury_notes":[],"coverage_weight":100,"components":{k:round(v,1) for k,v in self.f.items()},"score":round(sum(v*WEIGHTS[k] for k,v in self.f.items())/100,1),"star_attribution":a}
            self.b=make_baseline(self.r,self.f,self.top)
            self.now=datetime(2026,12,15,19,tzinfo=timezone.utc)
        def test_recovery(self):
            before=deepcopy(self.r); baseline=deepcopy(self.b)
            r=compare_refresh(self.r,self.b,{1:"available"},self.now)
            self.assertGreater(r["after"]["overall"],r["before"]["overall"])
            self.assertAlmostEqual(r["after"]["combined_injury_loss"],0)
            self.assertAlmostEqual(r["after"]["overall"]-r["before"]["overall"],r["before"]["combined_injury_loss"])
            self.assertEqual(self.r,before);self.assertEqual(self.b,baseline)
        def test_unresolved(self):
            self.assertIsNone(compare_refresh(self.r,self.b,{},self.now))
        def test_partial(self):
            r=compare_refresh(self.r,self.b,{1:"questionable"},self.now)
            self.assertGreater(r["after"]["overall"],r["before"]["overall"])
            self.assertGreater(r["after"]["combined_injury_loss"],0)
        def test_post_tip(self):
            with self.assertRaises(ValueError):compare_refresh(self.r,self.b,{1:"available"},datetime(2026,12,16,tzinfo=timezone.utc))
        def test_stale_baseline(self):
            self.b["factors"]["quality"]=50
            with self.assertRaises(ValueError):compare_refresh(self.r,self.b,{1:"available"},self.now)
        def test_exact_weight(self):
            x=compare_refresh(self.r,self.b,{1:"available"},self.now)
            self.assertAlmostEqual(x["after"]["overall"]-x["before"]["overall"],.2*(x["after"]["component"]-x["before"]["component"]))
    unittest.main()
