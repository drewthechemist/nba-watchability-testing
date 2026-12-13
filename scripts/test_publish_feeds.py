import copy,unittest
from datetime import datetime,timezone
from publish_feeds import validate
class TestPublisher(unittest.TestCase):
    def setUp(self):
        self.now=datetime.fromisoformat("2026-12-13T15:00:00+00:00")
        self.p={"schema":1,"date":"2026-12-13","captured_at":self.now.isoformat(),"model":"v0.4","complete_remaining_slate":True,"predictions":[{"game_id":1,"matchup":"ATL @ POR","score":75.4,"coverage_weight":55,"tipoff":"2026-12-14T01:00:00+00:00","components":{"competitive":80,"quality":70,"form":50,"close_tendency":50},"injury_notes":[],"injury_observed_at":"2026-12-13T14:50:00+00:00"}]}
        self.r={"schema":1,"model":"replay-v0.1","captured_at":self.now.isoformat(),"predictions":[{"game_id":2,"matchup":"CLE @ BOS","date":"2026-12-12","score":81,"coverage_weight":100}]}
    def test_valid(self):
        self.assertEqual(validate("pregame",self.p,self.now),self.now)
        self.assertEqual(validate("replay",self.r,self.now),self.now)
    def test_reject_envelope_and_incomplete(self):
        for k,v in [("secret","no"),("model","experimental"),("complete_remaining_slate",False),("date","2026-12-12")]:
            p=copy.deepcopy(self.p);p[k]=v
            with self.assertRaises(ValueError):validate("pregame",p,self.now)
    def test_reject_rows(self):
        for k,v in [("score",True),("coverage_weight",101),("tipoff",self.now.isoformat()),("components",{"raw":90}),("injury_notes",[{"status":"out"}]),("injury_observed_at","2026-12-13T16:00:00+00:00")]:
            p=copy.deepcopy(self.p);p["predictions"][0][k]=v
            with self.assertRaises(ValueError):validate("pregame",p,self.now)
    def test_spoiler_free(self):
        for k,v in [("home_score",100),("date","2026-12-13"),("date","2026-12-01")]:
            r=copy.deepcopy(self.r);r["predictions"][0][k]=v
            with self.assertRaises(ValueError):validate("replay",r,self.now)
if __name__=="__main__":unittest.main()
