import unittest
from elo_v2 import Policy, POLICIES, probability, update, replay, metrics
class EloTests(unittest.TestCase):
    def test_baseline(self):
        p=probability(1500,1500)
        h,a=update(1500,1500,101,100,POLICIES[0])
        self.assertAlmostEqual(h,1500+20*(1-p))
        self.assertAlmostEqual(h+a,3000)
    def test_margin(self):
        p=POLICIES[1]
        self.assertGreater(update(1500,1500,125,100,p)[0],update(1500,1500,101,100,p)[0])
    def test_chronology(self):
        g=dict(season=2024,date="2024-01-01",game_id=1,home="A",away="B",hs=100,vs=90)
        same={**g,"game_id":2}
        next_season={**g,"season":2025,"date":"2025-01-01","game_id":3}
        v=replay([next_season,same,g],POLICIES[2])
        self.assertEqual(v[0]["p"],v[1]["p"])
        self.assertGreater(v[2]["p"],v[0]["p"])
        self.assertEqual(replay([g,next_season],POLICIES[0])[0]["p"],replay([g,next_season],POLICIES[0])[1]["p"])
        self.assertEqual(metrics(v)["games"],3)
        with self.assertRaises(ValueError):replay([g,g],POLICIES[0])
if __name__=="__main__":unittest.main()
