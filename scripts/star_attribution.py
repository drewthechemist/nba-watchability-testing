"""Explain the existing v0.4 star component without changing its score."""
import math
from star_power_formula import contribution, component
def explain(top, roster, injury, matchup, coverage_weight, model="v0.4"):
    """Use exactly the four selected scoring tuples; no inferred injury statuses.
    Marginal penalty is the score change if this player alone had factor 1.
    Individual penalties are not additive because the component is capped.
    """
    if len(top)!=4 or not isinstance(coverage_weight,(int,float)) or not 20<=coverage_weight<=100:
        return None
    if len({pid for _,_,pid in top})!=4:
        return None
    allowed=set(matchup.split(" @ "))
    if len(allowed)!=2:return None
    rows=[]
    for value,factor,pid in top:
        if not math.isfinite(value) or not math.isfinite(factor) or not 0<=factor<=1:return None
        p=roster.get(pid,{})
        team=(p.get("team") or {}).get("abbreviation")
        first,last=p.get("first_name"),p.get("last_name")
        if team not in allowed or not isinstance(first,str) or not isinstance(last,str) or not first.strip() or not last.strip():return None
        status=injury.get(pid)
        if status not in (None,"available","out","injured","questionable","doubtful","probable"):return None
        expected={None:1,"available":1,"out":0,"injured":0,"questionable":.5,"doubtful":.15,"probable":.85}[status]
        if factor!=expected:return None
        rows.append({"player_id":pid,"name":first.strip()+" "+last.strip(),"team":team,"status":status or "not_listed","production":value,"availability_factor":factor})
    if any(sum(r["team"]==t for r in rows)!=2 for t in allowed):return None
    clamp=lambda x:max(0,min(100,x))
    raw=sum(contribution(r["production"],model)*r["availability_factor"] for r in rows)
    current=component(raw,model)
    for r in rows:
        restored=component(raw+contribution(r["production"],model)*(1-r["availability_factor"]),model)
        r["marginal_rating_loss"]=round(max(0,restored-current)*20/coverage_weight,2)
        r["weighted_production"]=round(contribution(r["production"],model)*r["availability_factor"],4)
        r["production"]=round(r["production"],4)
    full=component(sum(contribution(v,model) for v,_,_ in top),model)
    return {"component_score":round(current,1),"combined_rating_loss":round(max(0,full-current)*20/coverage_weight,2),"players":sorted(rows,key=lambda r:(-r["weighted_production"],r["player_id"]))}

if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def setUp(self):
            self.roster={i:{"first_name":"Example","last_name":str(i),"team":{"abbreviation":"ABC" if i<=2 else "DEF"}} for i in range(1,5)}
        def test_marginal(self):
            r=explain([(30,0,1),(20,1,2),(25,1,3),(15,1,4)],self.roster,{1:"out"},"ABC @ DEF",100)
            self.assertEqual(r["component_score"],40)
            self.assertEqual(r["combined_rating_loss"],4)
            self.assertEqual(next(p for p in r["players"] if p["player_id"]==1)["marginal_rating_loss"],4)
        def test_cap(self):
            r=explain([(80,0,1),(80,1,2),(80,1,3),(80,1,4)],self.roster,{1:"out"},"ABC @ DEF",100)
            self.assertEqual(r["combined_rating_loss"],0)
        def test_mismatch(self):
            self.assertIsNone(explain([(30,0,1),(20,1,2),(25,1,3),(15,1,4)],self.roster,{},"ABC @ DEF",100))
        def test_missing_roster(self):
            self.assertIsNone(explain([(30,1,1),(20,1,2),(25,1,3),(15,1,5)],self.roster,{},"ABC @ DEF",100))
        def test_partial_availability_and_reweighting(self):
            top=[(30,.5,1),(20,.15,2),(25,.85,3),(15,1,4)]
            r=explain(top,self.roster,{1:"questionable",2:"doubtful",3:"probable"},"ABC @ DEF",75)
            self.assertEqual(r["component_score"],36.2)
            self.assertAlmostEqual(r["combined_rating_loss"],6.36,places=2)
            self.assertEqual([p["player_id"] for p in r["players"]],[3,1,4,2])
        def test_multiple_absences_and_cap(self):
            r=explain([(60,0,1),(50,0,2),(70,1,3),(50,1,4)],self.roster,{1:"out",2:"out"},"ABC @ DEF",100)
            self.assertEqual(r["component_score"],80)
            self.assertEqual(r["combined_rating_loss"],4)
            self.assertEqual(sum(p["marginal_rating_loss"] for p in r["players"]),8)
        def test_duplicate_identity_and_wrong_team(self):
            self.assertIsNone(explain([(30,1,1),(20,1,1),(25,1,3),(15,1,4)],self.roster,{},"ABC @ DEF",100))
            self.roster[4]["team"]["abbreviation"]="XYZ"
            self.assertIsNone(explain([(30,1,1),(20,1,2),(25,1,3),(15,1,4)],self.roster,{},"ABC @ DEF",100))
        def test_no_report_is_not_confirmation(self):
            r=explain([(30,1,1),(20,1,2),(25,1,3),(15,1,4)],self.roster,{1:"available"},"ABC @ DEF",100)
            status={p["player_id"]:p["status"] for p in r["players"]}
            self.assertEqual(status[1],"available")
            self.assertEqual(status[2],"not_listed")
            self.assertEqual(r["combined_rating_loss"],0)
        def test_randomized_publisher_reconciliation(self):
            import random
            from publish_feeds import validate_attribution
            rng=random.Random(741)
            states={"out":0,"injured":0,"questionable":.5,"doubtful":.15,"probable":.85,"available":1}
            for _ in range(1000):
                injury={i:rng.choice(list(states)) for i in range(1,5)}
                top=[(rng.uniform(5,65),states[injury[i]],i) for i in range(1,5)]
                coverage=rng.choice([75,80,95,100])
                a=explain(top,self.roster,injury,"ABC @ DEF",coverage)
                self.assertIsNotNone(a)
                validate_attribution({"matchup":"ABC @ DEF","coverage_weight":coverage,"components":{"star_availability":a["component_score"]},"star_attribution":a})
                self.assertLessEqual(a["combined_rating_loss"],20/coverage*100+.01)
    unittest.main()
