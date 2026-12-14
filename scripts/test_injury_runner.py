import unittest,io,json,zipfile
from datetime import datetime,timedelta
from copy import deepcopy
from test_adaptive_injuries import AdaptiveTests
from run_adaptive_injuries import run
from load_injury_baseline import extract

class RunnerTests(unittest.TestCase):
    def setUp(self):
        fixture=AdaptiveTests();fixture.setUp()
        self.now=fixture.now;self.feed=fixture.feed
        self.baseline={"schema":1,"model":"v0.4","date":self.feed["date"],"captured_at":self.feed["captured_at"],"games":[fixture.baseline]}
        self.calls=0;self.charges=0;self.publications=[]
    def fetch(self,ids,cursor):
        self.calls+=1
        self.assertEqual(ids,[1,2,3,4]);self.assertIsNone(cursor)
        return {"data":[{"player":{"id":1},"status":"Out"}],"meta":{"next_cursor":None}}
    def admit(self):self.charges+=1
    def publish(self,before,after):
        self.publications.append((before,after))
        return "published"
    def execute(self,feed=None,baseline=None,now=None):
        now=now or self.now
        return run(feed if feed is not None else self.feed,baseline if baseline is not None else self.baseline,now,self.fetch,self.admit,lambda:now+timedelta(seconds=1),self.publish)
    def test_due_and_repeat(self):
        self.assertEqual(self.execute(),{"status":"published","games":1})
        self.assertEqual((self.calls,self.charges),(1,1))
        updated=self.publications[-1][1]
        self.assertEqual(updated["captured_at"],self.feed["captured_at"])
        self.assertEqual(self.execute(feed=updated,now=self.now+timedelta(minutes=1))["status"],"not_due")
        self.assertEqual(self.calls,1)
        self.assertEqual(self.execute(feed=updated,now=self.now+timedelta(minutes=31))["status"],"published")
        self.assertEqual(self.calls,2)
    def test_no_matching_baseline_no_calls(self):
        b=deepcopy(self.baseline);b["captured_at"]=(self.now-timedelta(hours=3)).isoformat()
        self.assertEqual(self.execute(baseline=b)["status"],"baseline_unavailable")
        self.assertEqual(self.calls,0)
    def test_no_upcoming(self):
        self.assertEqual(self.execute(now=self.now+timedelta(hours=2))["status"],"not_due")
        self.assertEqual(self.calls,0)
    def test_mismatched_player(self):
        b=deepcopy(self.baseline);b["games"][0]["players"][0]["name"]="Wrong"
        self.assertEqual(self.execute(baseline=b)["status"],"baseline_unavailable")
        self.assertEqual(self.calls,0)
    def test_artifact_matching(self):
        run_info={"id":123,"run_attempt":1,"head_sha":"abc","created_at":(self.now-timedelta(hours=3)).isoformat(),"updated_at":self.now.isoformat()}
        snap={"run_id":123,"run_attempt":1,"commit":"abc","captured_at":self.feed["captured_at"],"complete_remaining_slate":True}
        def blob(s):
            f=io.BytesIO()
            with zipfile.ZipFile(f,"w") as z:
                z.writestr("injury-baseline.json",json.dumps(self.baseline));z.writestr("predictions.json",json.dumps(s))
            return f.getvalue()
        self.assertEqual(extract(blob(snap),run_info,self.feed),self.baseline)
        with self.assertRaises(ValueError):extract(blob({**snap,"commit":"wrong"}),run_info,self.feed)
        self.assertIsNone(extract(blob({**snap,"complete_remaining_slate":False}),run_info,self.feed))
if __name__=="__main__":unittest.main()
