import unittest
from predictive_outcomes import derive
class Test(unittest.TestCase):
    def setUp(self):
        self.g={1:{"status":"Final","date":"2026-12-17","home_team":{"id":1},"visitor_team":{"id":2},"home_team_score":90,"visitor_team_score":90}}
        self.rows=[{"game":{"id":1,"date":"2026-12-17"},"team":{"id":tid},"player":{"id":tid*10+i},"pts":pts} for tid,values in [(1,[51,12,10,9,8]),(2,[44,15,12,10,9])] for i,pts in enumerate(values)]
    def test_outcomes(self):
        result=derive(self.g,self.rows,"2026-12-17",{1:{20,99}})[0]
        self.assertEqual(result["outcomes"],[{"player_id":10,"final_points":51},{"player_id":20,"final_points":44}])
        self.assertEqual(result["missing_alerted_players"],[99])
        self.assertEqual(result["player_count"],10)
    def test_reject(self):
        for rows in [self.rows[:-1],self.rows+[self.rows[0]],[{**self.rows[0],"pts":50}]+self.rows[1:],[{**self.rows[0],"pts":None}]+self.rows[1:]]:
            self.assertEqual(derive(self.g,rows,"2026-12-17",{1:{20}}),[])
        self.assertEqual(derive(self.g,self.rows,"2026-12-16",{1:{20}}),[])
        self.assertEqual(derive(self.g,self.rows,"2026-12-17",{}),[])
    def test_missed_milestone(self):
        self.assertEqual(derive(self.g,self.rows,"2026-12-17",{1:set()})[0]["outcomes"],[{"player_id":10,"final_points":51}])
if __name__=="__main__":unittest.main()
