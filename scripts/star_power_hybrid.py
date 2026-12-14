"""Experimental linear body with smooth upper tail, calibrated on training only."""
import math,json,sys,unittest
from pathlib import Path
from statistics import median,mean
from reconstruct_star_history import reconstruct
from star_power_v2 import total,legacy,EXPONENTS
from star_injury_sensitivity import percentile

def normalize(raw,scale,knee):
    if not math.isfinite(raw) or raw<0 or not math.isfinite(scale) or scale<=0 or not 0<knee<100:raise ValueError("Invalid curve")
    x=raw/scale
    return x if x<=knee else knee-(100-knee)*math.expm1(-(x-knee)/(100-knee))
def calibrate(rows,e,knee):
    target=median(legacy(r["players"]) for r in rows)
    typical=median(total(r["players"],e) for r in rows)
    if not 0<target<100 or typical<=0:raise ValueError("Degenerate training sample")
    inverse=target if target<=knee else knee-(100-knee)*math.log1p(-(target-knee)/(100-knee))
    return typical/inverse
def report(rows):
    days=sorted({r["date"] for r in rows})
    if len(days)<10 or len(rows)<60:return {"status":"insufficient_sample"}
    split=int(len(days)*.7);train=[r for r in rows if r["date"] in days[:split]];test=[r for r in rows if r["date"] in days[split:]]
    if len(train)<40 or len(test)<15:return {"status":"insufficient_sample"}
    elite=percentile([v for r in train for v,_,_ in r["players"]],.9)
    ordinary=percentile([v for r in train for v,_,_ in r["players"]],.5)
    def metrics(score):
        full=[];old=[];el=[];ord=[];two=[]
        for r in test:
            p=r["players"];s=score(p);full.append(s);old.append(legacy(p))
            for v,_,pid in p:
                loss=(s-score([(a,0 if i==pid else f,i) for a,f,i in p]))*.2
                if v>=elite:el.append(loss)
                elif v<=ordinary:ord.append(loss)
            ids={i for _,_,i in sorted(p,key=lambda x:(-x[0],x[2]))[:2]}
            two.append((s-score([(v,0 if i in ids else f,i) for v,f,i in p]))*.2)
        return {"median":median(full),"p10":percentile(full,.1),"p90":percentile(full,.9),"mean_abs_overall_delta":mean(abs(a-b)*.2 for a,b in zip(full,old)),"elite_out":mean(el),"ordinary_out":mean(ord),"elite_ratio":mean(el)/mean(ord),"top_two_out":mean(two)}
    if not any(v>=elite for r in test for v,_,_ in r["players"]) or not any(v<=ordinary for r in test for v,_,_ in r["players"]):return {"status":"insufficient_holdout_tiers"}
    base=metrics(legacy);models=[]
    for e in EXPONENTS[1:]:
        for knee in (85,90,95):
            k=calibrate(train,e,knee)
            m=metrics(lambda p:normalize(total(p,e),k,knee))
            # Exploratory engineering targets; not evidence of actual enjoyment.
            checks={"elite_loss_preserved":m["elite_out"]>=.9*base["elite_out"],"relative_premium":m["elite_ratio"]>=1.15*base["elite_ratio"],"median_stable":abs(m["median"]-base["median"])<=2,"overall_stable":m["mean_abs_overall_delta"]<=1.5,"spread_preserved":m["p90"]-m["p10"]>=.8*(base["p90"]-base["p10"])}
            models.append({"exponent":e,"knee":knee,"scale":k,**m,"checks":checks,"passes":sum(checks.values())})
    return {"status":"exploratory","training_games":len(train),"evaluation_games":len(test),"legacy":base,"models":models,"limitations":"Previously inspected holdout reused for exploratory design; new unseen dates required for final validation. Full availability and simulated absences, inferred rosters."}
class Tests(unittest.TestCase):
    def test_linear_body(self):
        self.assertEqual(normalize(40,1,90),40)
    def test_continuity(self):
        self.assertAlmostEqual(normalize(90,1,90),90)
        self.assertAlmostEqual((normalize(90.00001,1,90)-90)/.00001,1,places=5)
    def test_tail(self):
        self.assertLess(normalize(120,1,90),normalize(150,1,90))
        self.assertLess(normalize(150,1,90),100)
    def test_calibration(self):
        rows=[{"players":[(v,1,i) for i,v in enumerate([35,35,30,30])]}]
        for knee in (85,90,95):
            k=calibrate(rows,1.5,knee)
            self.assertAlmostEqual(normalize(total(rows[0]["players"],1.5),k,knee),legacy(rows[0]["players"]))
    def test_invalid(self):
        with self.assertRaises(ValueError):normalize(1,0,90)
        self.assertEqual(report([])["status"],"insufficient_sample")
if __name__=="__main__":
    if sys.argv[1]=="--test":unittest.main(argv=[sys.argv[0]])
    else:print(json.dumps(report(reconstruct(json.loads(Path(sys.argv[1]).read_text()))),indent=2,allow_nan=False))
