import unittest
from historical_exposure import Exposure, lineup
def row(t,ev,kind=1,period=1,home=(1,2,3,4,5),away=(6,7,8,9,10),p1=1,p2=11):
    return dict(secs_game=t,number_event=ev,msg_type=kind,period=period,
        lineup_home=",".join(f"{p} Player" for p in home),
        lineup_away=",".join(f"{p} Player" for p in away),
        player1_name=f"{p1} Player",player2_name=f"{p2} Player")
class ExposureTests(unittest.TestCase):
    def start(self):
        e=Exposure();e.push(row(0,1,12));return e
    def test_substitution_causal(self):
        e=self.start();e.push(row(60,2,8,home=(11,2,3,4,5)))
        self.assertEqual(e.snapshot(1)["seconds_played"],60)
        self.assertEqual(e.snapshot(11)["seconds_played"],0)
        e.push(row(90,3,1,home=(11,2,3,4,5),p1=11))
        self.assertEqual(e.snapshot(11)["seconds_played"],30)
        self.assertEqual(e.snapshot(11)["fga"],1)
        self.assertFalse(e.snapshot(1)["on_court"])
        self.assertEqual(sum(e.seconds.values()),900)
    def test_shot_and_foul_counts(self):
        e=self.start()
        for i,k in enumerate((1,2,3,6),2):e.push(row(i*10,i,k))
        self.assertEqual(e.snapshot(1),dict(seconds_played=50,on_court=True,fga=2,ft_events=1,foul_events=1))
    def test_period_boundary(self):
        e=self.start();e.push(row(720,2,13))
        e.push(row(720,3,12,period=2,home=(11,2,3,4,5)))
        e.push(row(750,4,1,period=2,home=(11,2,3,4,5),p1=11))
        self.assertEqual(e.snapshot(1)["seconds_played"],720)
        self.assertEqual(e.snapshot(11)["seconds_played"],30)
    def test_invalid_lineup(self):
        for v in ("","1 A,1 A,2 B,3 C,4 D"):
            with self.assertRaises(ValueError):lineup(v)
    def test_unexplained_change(self):
        with self.assertRaises(ValueError):self.start().push(row(60,2,1,home=(11,2,3,4,5),p1=11))
    def test_bad_substitution(self):
        with self.assertRaises(ValueError):self.start().push(row(60,2,8,home=(11,2,3,4,5),p1=2))
    def test_duplicate_event(self):
        with self.assertRaises(ValueError):self.start().push(row(60,1))
    def test_absent_shooter(self):
        with self.assertRaises(ValueError):self.start().push(row(60,2,p1=11))
    def test_missing_opening_lineup(self):
        with self.assertRaises(ValueError):Exposure().push(row(10,1))
    def test_missing_period_boundary(self):
        with self.assertRaises(ValueError):self.start().push(row(720,2,12,period=2))
if __name__=="__main__":unittest.main()
