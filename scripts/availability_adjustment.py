"""Experimental availability adjustment relative to the team's recent observed roster.
Uses a player's appearance rate over the last 10 completed team games as a
proxy for how much their availability is already embedded in team form.
No causal claim or calibrated estimate of wins/points is made.
"""
import math
def adjustment(stars, recent_games, appearances, team):
    games=set(recent_games.get(team,[]))
    if len(games)<5:return 0.0
    total=0.0
    for value,expected,pid in sorted(stars.get(team,[]),key=lambda x:(-x[0],x[2]))[:3]:
        observed=len(games.intersection(appearances.get(pid,set())))/len(games)
        # Rating units are a provisional heuristic, not measured player impact.
        total+=max(0,min(45,value))*0.6*(expected-observed)
    return max(-45,min(45,total))
def probability(home_elo,away_elo,home_adjustment,away_adjustment):
    return 1/(1+10**((away_elo+away_adjustment-home_elo-home_adjustment-55)/400))
if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def test_absence(self):
            games={1:list(range(10))}
            self.assertEqual(adjustment({1:[(30,0,9)]},games,{9:set()},1),0)
            self.assertAlmostEqual(adjustment({1:[(30,0,9)]},games,{9:set(range(10))},1),-18)
            self.assertAlmostEqual(adjustment({1:[(30,1,9)]},games,{9:set()},1),18)
            self.assertEqual(adjustment({1:[(30,0,9)]},{1:[1]}, {9:{1}},1),0)
        def test_probability(self):
            self.assertLess(probability(1500,1500,-20,0),probability(1500,1500,0,0))
    unittest.main()
