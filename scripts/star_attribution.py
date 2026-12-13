"""Explain the existing v0.4 star component without changing its score."""
import math
def explain(top, roster, injury, matchup, coverage_weight):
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
    raw=sum(r["production"]*r["availability_factor"] for r in rows)/1.5
    current=clamp(raw)
    for r in rows:
        restored=clamp(raw+r["production"]*(1-r["availability_factor"])/1.5)
        r["marginal_rating_loss"]=round(max(0,restored-current)*20/coverage_weight,2)
        r["weighted_production"]=round(r["production"]*r["availability_factor"],4)
        r["production"]=round(r["production"],4)
    full=clamp(sum(v for v,_,_ in top)/1.5)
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
    unittest.main()
