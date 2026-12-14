import unittest
from historical_clock_audit import clock,summarize
class ClockAudit(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(clock(4,":09.5"),clock(4,"0:09.5"))
        self.assertEqual(clock(4,"9.5"),clock(4,"0:09.5"))
        self.assertEqual(clock(5,"5:00"),2880)
        self.assertIsNone(clock(1,"13:00"))
    def test_reversal(self):
        def p(i,c):return dict(game_id=1,order=i,period=4,clock=c,home_score=100,away_score=100,description="not retained")
        r=summarize({"data":[p(1,"5:00"),p(2,"5:10")]},1)
        self.assertEqual(r["counts"]["clock_reversals"],1)
        self.assertEqual(r["samples"][0]["backward_seconds"],10)
        self.assertNotIn("description",str(r))
if __name__=="__main__":unittest.main()
