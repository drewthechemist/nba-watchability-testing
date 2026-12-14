"""Offline cross-version integration checks; no network."""
import unittest,random
from datetime import datetime,timezone
from star_power_formula import LEGACY,PREMIUM,score
from star_attribution import explain
from publish_feeds import validate_attribution,validate
from adaptive_injuries import make_baseline,refresh_row,WEIGHTS
from star_power_shadow import load_candidate
from star_power_hybrid import normalize
from star_power_v2 import total
class Tests(unittest.TestCase):
    def row(self,model,top,statuses):
        roster={i:{"first_name":"Example","last_name":str(i),"team":{"abbreviation":"ABC" if i<=2 else "DEF"}} for i in range(1,5)}
        a=explain(top,roster,statuses,"ABC @ DEF",100,model)
        f={k:75.12345 for k in WEIGHTS};f["star_availability"]=score(top,model)
        r={"game_id":1,"matchup":"ABC @ DEF","tipoff":"2026-12-15T23:00:00Z","injury_observed_at":"2026-12-15T18:00:00Z","injury_notes":[],"coverage_weight":100,"components":{k:round(v,1) for k,v in f.items()},"score":round(sum(v*WEIGHTS[k] for k,v in f.items())/100,1),"star_attribution":a}
        return r,f
    def test_candidate_exact(self):
        c=load_candidate();rng=random.Random(741)
        for _ in range(1000):
            p=[(rng.uniform(-5,65),rng.choice([0,.15,.5,.85,1]),i) for i in range(1,5)]
            self.assertAlmostEqual(score(p,PREMIUM),normalize(total(p,c["exponent"]),c["scale"],c["knee"]),places=12)
    def test_attribution_reconciliation(self):
        rng=random.Random(843);states={"out":0,"questionable":.5,"doubtful":.15,"probable":.85,"available":1}
        for model in (LEGACY,PREMIUM):
            for _ in range(1500):
                status={i:rng.choice(list(states)) for i in range(1,5)}
                top=[(rng.uniform(5,65),states[status[i]],i) for i in status]
                r,f=self.row(model,top,status)
                validate_attribution(r,model)
                make_baseline(r,f,top,model)
    def test_refresh_and_cross_version_rejection(self):
        for model in (LEGACY,PREMIUM):
            p=[(45.12345,0,1),(29.23456,1,2),(35.34567,1,3),(24.45678,1,4)]
            r,f=self.row(model,p,{1:"out"})
            b=make_baseline(r,f,p,model)
            now=datetime(2026,12,15,19,tzinfo=timezone.utc)
            updated=refresh_row(r,b,{1:"available"},now,model)
            self.assertGreater(updated["score"],r["score"])
            self.assertEqual(updated["star_attribution"]["combined_rating_loss"],0)
            for k in f:
                if k!="star_availability":self.assertEqual(updated["components"][k],r["components"][k])
            with self.assertRaises(ValueError):validate_attribution(updated,PREMIUM if model==LEGACY else LEGACY)
    def test_unknown_model(self):
        with self.assertRaises(ValueError):score([(30,1,1)],"unexpected")
if __name__=="__main__":unittest.main()
