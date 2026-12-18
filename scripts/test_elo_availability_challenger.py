import unittest
from datetime import datetime,timedelta,timezone
from elo_availability_challenger import team_adjustment,evaluate
class TestAvailability(unittest.TestCase):
    def test_absence_return_scope(self):
        games={1:list(range(20))}
        stars={1:[(50,1,99)]}
        def adjust(status,played):
            return team_adjustment(7,1,"BOS",stars,games,{99:set(played)},{(7,99):{"team":"Boston Celtics","team_id":1,"status":status}})[0]
        self.assertAlmostEqual(adjust("out",range(20)),-60)
        self.assertEqual(adjust("out",[]),0)
        self.assertEqual(adjust("available",[]),60)
        self.assertAlmostEqual(adjust("available",range(20)),0)
        self.assertLess(adjust("out",range(10,20)),adjust("out",range(10)))
        self.assertEqual(team_adjustment(8,1,"BOS",stars,games,{99:set(range(20))},{(7,99):{"team":"Boston Celtics","team_id":1,"status":"out"}}),(0,[]))
        self.assertEqual(team_adjustment(7,1,"BOS",stars,games,{99:set(range(20))},{(7,99):{"team":"Boston Celtics","team_id":2,"status":"out"}}),(0,[]))
    def test_quality_and_stale(self):
        now=datetime.now(timezone.utc);tip=now+timedelta(hours=1)
        row={"components":{"competitive":90,"quality":50,"form":50,"star_availability":80}}
        ratings={"BOS":1500,"NYK":1500}
        args=(row,ratings,7,"BOS","NYK",(1,2),tip,now,{(7,99):{"team":"Boston Celtics","team_id":1,"status":"out"}},now,{1:[(50,1,99)]},{1:list(range(20))},{99:set(range(20))})
        result=evaluate(*args)
        self.assertEqual(result["team_quality"],50)
        self.assertEqual(result["home_adjustment"],-60)
        self.assertEqual(ratings["BOS"],1500)
        stale=list(args);stale[9]=now-timedelta(hours=2)
        self.assertIsNone(evaluate(*stale))
if __name__=="__main__":unittest.main()
