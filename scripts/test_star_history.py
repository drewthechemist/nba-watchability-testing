import unittest
from reconstruct_star_history import reconstruct,diagnostics
def row(day,gid,pid,tid,pts):
    return {"game":{"date":day,"id":gid},"player":{"id":pid},"team":{"id":tid},"min":"30:00","pts":pts,"reb":0,"ast":0,"stl":0,"blk":0,"turnover":0}
def fixture():
    rows=[]
    for d in range(1,8):
        for pid,tid in [(1,10),(2,10),(3,20),(4,20)]:
            rows.append(row(f"2026-11-{d:02}",d,pid,tid,100 if d==6 else pid*10))
    return {"version":1,"season":2026,"through":"2026-11-07","rows":rows}
class Test(unittest.TestCase):
    def test_minimum_and_no_same_day_leakage(self):
        result=reconstruct(fixture())
        self.assertEqual([r["game_id"] for r in result],[6,7])
        p={pid:v for v,_,pid in result[0]["players"]}
        self.assertEqual(p,{1:10,2:20,3:30,4:40})
        q={pid:v for v,_,pid in result[1]["players"]}
        self.assertEqual(q[1],25)
    def test_duplicate(self):
        f=fixture();f["rows"].append(f["rows"][0])
        with self.assertRaises(ValueError):reconstruct(f)
    def test_order_independent(self):
        f=fixture();a=reconstruct(f);f["rows"].reverse()
        self.assertEqual(a,reconstruct(f))
    def test_insufficient(self):
        self.assertEqual(diagnostics(reconstruct(fixture()))["status"],"insufficient_sample")
    def test_holdout(self):
        from datetime import date,timedelta
        rows=[]
        for i in range(20):
            for j in range(5):
                rows.append({"date":str(date(2026,11,1)+timedelta(days=i)),"game_id":i*5+j,"players":[(20+j,1,1),(25,1,2),(30,1,3),(35+i/3,1,4)]})
        out=diagnostics(rows)
        self.assertEqual(out["status"],"diagnostics_ready")
        self.assertEqual(out["training_games"],70)
        self.assertEqual(out["holdout_games"],30)
        self.assertEqual(len(out["models"]),4)
        self.assertLess(out["training_through"],out["holdout_from"])
if __name__=="__main__":unittest.main()
