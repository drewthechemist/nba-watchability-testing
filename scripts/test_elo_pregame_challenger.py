import unittest
from elo_pregame_challenger import current_ratings,challenger
class ChallengerTest(unittest.TestCase):
    def test_isolation(self):
        prior={str(i):1500.0 for i in range(30)}
        g=dict(game_id=1,date="2026-12-17",home="0",away="1",hs=120,vs=90)
        future={**g,"game_id":2,"date":"2026-12-18"}
        ratings=current_ratings(prior,[g,future],"2026-12-18")
        self.assertEqual(ratings,current_ratings(prior,[g],"2026-12-18"))
        self.assertEqual(prior["0"],1500)
        self.assertGreater(ratings["0"],ratings["1"])
        row={"components":{"competitive":90,"quality":50,"form":60,"market_competitiveness":80}}
        result=challenger(row,ratings,"0","1")
        self.assertEqual(row["components"]["competitive"],90)
        self.assertTrue(0<=result["score"]<=100)
if __name__=="__main__":unittest.main()
