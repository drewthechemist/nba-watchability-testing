import unittest
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from copy import deepcopy
from adaptive_injuries import interval,due,make_baseline,refresh_row,fetch_targeted
from star_attribution import explain
from publish_feeds import validate

class AdaptiveTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,14,12,0,tzinfo=ZoneInfo("America/New_York"))
        self.observed=self.now-timedelta(hours=2)
        self.roster={i:{"first_name":"Example","last_name":str(i),"team":{"abbreviation":"BOS" if i<=2 else "NYK"}} for i in range(1,5)}
        self.top=[(30,0,1),(20,1,2),(25,1,3),(15,1,4)]
        self.factors={"competitive":80,"quality":70,"form":50,"close_tendency":50,"star_availability":40,"market_competitiveness":70,"pace_proxy":60}
        a=explain(self.top,self.roster,{1:"out"},"BOS @ NYK",100)
        self.row={"game_id":1,"matchup":"BOS @ NYK","score":63,"coverage_weight":100,"tipoff":(self.now+timedelta(hours=2)).isoformat(),"components":dict(self.factors),"injury_notes":[{"name":"Example 1","team":"BOS","status":"out","source":"BALLDONTLIE injury feed","observed_at":self.observed.isoformat(),"game_specific":False}],"injury_observed_at":self.observed.isoformat(),"star_attribution":a}
        self.row["score"]=round((80*25+70*15+50*5+50*10+40*20+70*20+60*5)/100,1)
        self.baseline=make_baseline(self.row,self.factors,self.top)
        self.feed={"schema":1,"date":"2026-12-14","captured_at":self.observed.isoformat(),"model":"v0.4","complete_remaining_slate":True,"predictions":[self.row]}
    def test_intervals(self):
        for s,expected in [(0,None),(1,900),(3600,900),(3601,1800),(10800,1800),(10801,3600),(21600,3600),(21601,7200)]:
            self.assertEqual(interval(s),expected)
        self.assertEqual(due(self.feed,self.now),[self.row])
        self.assertEqual(due(self.feed,self.now+timedelta(hours=2)),[])
    def test_unchanged(self):
        updated=refresh_row(self.row,self.baseline,{1:"out"},self.now)
        self.assertEqual(updated["score"],self.row["score"])
        self.assertEqual(updated["star_attribution"],self.row["star_attribution"])
        self.assertEqual(updated["injury_observed_at"],self.now.isoformat())
        self.assertEqual(self.row["injury_observed_at"],self.observed.isoformat())
        validate("pregame",{**self.feed,"captured_at":self.now.isoformat(),"predictions":[updated]},self.now)
    def test_explicit_recovery_and_new_injury(self):
        updated=refresh_row(self.row,self.baseline,{1:"available",3:"questionable"},self.now)
        self.assertEqual(updated["components"]["star_availability"],51.7)
        self.assertGreater(updated["score"],self.row["score"])
        self.assertEqual([x["name"] for x in updated["injury_notes"]],["Example 3"])
    def test_missing_adverse_report_holds(self):
        self.assertIsNone(refresh_row(self.row,self.baseline,{},self.now))
    def test_identity_change_holds(self):
        b=deepcopy(self.baseline);b["players"][0]["team"]="LAL"
        with self.assertRaises(ValueError):refresh_row(self.row,b,{1:"out"},self.now)
    def test_no_rounding_drift(self):
        a=refresh_row(self.row,self.baseline,{1:"available"},self.now)
        b=refresh_row(a,self.baseline,{1:"out"},self.now+timedelta(minutes=1))
        self.assertEqual(b["score"],self.row["score"])
    def test_budget_and_pagination(self):
        charges=[]
        def fetch(ids,cursor):
            self.assertEqual(ids,[1,2])
            return {"data":[{"player":{"id":1 if cursor is None else 2},"status":"Out"}],"meta":{"next_cursor":1 if cursor is None else None}}
        self.assertEqual(fetch_targeted([1,2],fetch,lambda:charges.append(1)),{1:"out",2:"out"})
        self.assertEqual(len(charges),2)
        charges.clear()
        with self.assertRaises(ValueError):fetch_targeted([1],lambda ids,cursor:{"data":[],"meta":{"next_cursor":(cursor or 0)+1}},lambda:charges.append(1))
        self.assertEqual(len(charges),3)
    def test_conflict_and_unexpected_player(self):
        for data in [[{"player":{"id":1},"status":"Out"},{"player":{"id":1},"status":"Questionable"}],[{"player":{"id":2},"status":"Out"}]]:
            with self.assertRaises(ValueError):fetch_targeted([1],lambda ids,cursor:{"data":data,"meta":{}},lambda:None)
    def test_admission_denial_prevents_fetch(self):
        def deny():raise RuntimeError("budget")
        def fetch(*args):self.fail("Provider called after denial")
        with self.assertRaises(RuntimeError):fetch_targeted([1],fetch,deny)
if __name__=="__main__":unittest.main()
