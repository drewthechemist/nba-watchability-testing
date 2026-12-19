import unittest
from player_historical_benchmarks import build,played

def row(i,pts=20,minutes="30:00",**extra):
    return {"player":{"id":1},"game":{"id":i,"date":"2026-12-17"},"pts":pts,"min":minutes,**extra}

def payload(rows):
    return {"version":1,"season":2026,"through":"2026-12-17","rows":rows}

class Benchmarks(unittest.TestCase):
    def test_distribution(self):
        p=build(payload([row(i,i*3,reb=i) for i in range(1,21)]),"2026-12-18")["players"]["1"]
        self.assertEqual(p["pts"]["p90"],54)
        self.assertEqual(p["pts"]["p95"],57)
        self.assertEqual(p["pts"]["max"],60)
        self.assertEqual(p["pts"]["milestones"]["50"],.2)
        self.assertNotIn("fg3m",p)
    def test_dnp_and_minimum(self):
        p=build(payload([row(i) for i in range(1,20)]+[row(20,0,"0:00")]),"2026-12-18")
        self.assertEqual(p["players"],{})
    def test_duplicate(self):
        with self.assertRaises(ValueError):build(payload([row(1),row(1)]),"2026-12-18")
    def test_leakage(self):
        with self.assertRaises(ValueError):build(payload([]),"2026-12-17")
        r=row(1);r["game"]["date"]="2026-12-18"
        with self.assertRaises(ValueError):build(payload([r]),"2026-12-19")
    def test_invalid_values(self):
        for v in (None,False,"0:00","nan","2:60","-1:00"):
            self.assertFalse(played(v))
        self.assertTrue(played("0:01"))
        p=build(payload([row(1,True),row(2,20)]),"2026-12-18",minimum=1)
        self.assertEqual(p["players"]["1"]["pts"]["n"],1)

if __name__=="__main__":unittest.main()
