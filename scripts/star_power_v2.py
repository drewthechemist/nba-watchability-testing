"""Experimental star-power challenger. No provider, database or production writes."""
import math
from statistics import median
EXPONENTS=(1.0,1.3,1.5,1.7)
REFERENCE=30.0
def transform(production,exponent):
    if not math.isfinite(production) or exponent not in EXPONENTS:raise ValueError("Invalid production or exponent")
    return REFERENCE*(max(0,production)/REFERENCE)**exponent
def total(players,exponent):
    if len(players)!=4 or len({p[2] for p in players})!=4:raise ValueError("Four distinct players required")
    if any(not math.isfinite(f) or not 0<=f<=1 for _,f,_ in players):raise ValueError("Invalid availability")
    return sum(transform(v,exponent)*f for v,f,_ in players)
def normalize(value,scale):
    if not math.isfinite(scale) or scale<=0 or not math.isfinite(value) or value<0:raise ValueError("Invalid normalization")
    return -100*math.expm1(-value/scale)
def legacy(players):
    return max(0,min(100,sum(v*f for v,f,_ in players)/1.5))
def calibrate(slates,exponent):
    """Match median legacy component on TRAINING snapshots only; never use test outcomes."""
    if not slates:raise ValueError("Empty calibration sample")
    target=median(legacy(p) for p in slates)
    typical=median(total(p,exponent) for p in slates)
    if not 0<target<100 or typical<=0:raise ValueError("Degenerate calibration sample")
    return typical/-math.log1p(-target/100)
def evaluate(players,exponent,scale,coverage=100):
    if not 20<=coverage<=100:raise ValueError("Invalid coverage")
    raw=total(players,exponent)
    score=normalize(raw,scale)
    full=normalize(sum(transform(v,exponent) for v,_,_ in players),scale)
    marginal={pid:(normalize(raw+transform(v,exponent)*(1-f),scale)-score)*20/coverage for v,f,pid in players}
    return {"component":score,"legacy_component":legacy(players),"overall_delta":(score-legacy(players))*20/coverage,"combined_injury_loss":(full-score)*20/coverage,"marginal_injury_loss":marginal}
if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def players(self,values,factors=(1,1,1,1)):
            return [(v,f,i) for i,(v,f) in enumerate(zip(values,factors))]
        def test_linear(self):
            self.assertAlmostEqual(transform(45,1),45)
        def test_superstar(self):
            a=self.players([60,30,20,20]);b=self.players([35,35,30,30])
            self.assertEqual(legacy(a),legacy(b))
            for e in EXPONENTS[1:]:self.assertGreater(total(a,e),total(b,e))
        def test_injury(self):
            p=self.players([60,30,20,20],(0,1,0,1))
            r=evaluate(p,1.5,80)
            self.assertGreater(r["marginal_injury_loss"][0],r["marginal_injury_loss"][2])
            self.assertGreater(r["combined_injury_loss"],0)
        def test_smooth(self):
            self.assertLess(normalize(150,80),normalize(250,80))
            self.assertLess(normalize(250,80),100)
        def test_calibration(self):
            s=[self.players([25,25,25,25]),self.players([30,30,30,30]),self.players([35,35,35,35])]
            for e in EXPONENTS:
                k=calibrate(s,e)
                self.assertAlmostEqual(median(normalize(total(p,e),k) for p in s),median(legacy(p) for p in s))
        def test_invalid(self):
            with self.assertRaises(ValueError):total([(30,1,1)]*4,1.5)
            with self.assertRaises(ValueError):calibrate([],1.5)
            with self.assertRaises(ValueError):normalize(1,0)
        def test_zero_and_negative(self):
            self.assertEqual(transform(-5,1.5),0)
            self.assertEqual(normalize(0,80),0)
        def test_availability(self):
            a=self.players([60,30,20,20],(.5,1,1,1))
            b=self.players([60,30,20,20])
            self.assertAlmostEqual(total(b,1.5)-total(a,1.5),transform(60,1.5)/2)
    unittest.main()
