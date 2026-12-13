"""Experimental momentum from sampled scores, not play-by-play.
All elapsed windows are game-clock seconds; gaps are wall-clock seconds.
"""
from collections import defaultdict,deque
from live_intensity import clock

def elapsed(row):
    p,c=row["period"],clock(row["clock"])
    if c is None:return None
    return (p-1)*720+720-c if p<=4 else 2880+(p-5)*300+300-c

class Momentum:
    def __init__(self):
        self.history=defaultdict(deque)
    def update(self,rows,now):
        active={r["game_id"] for r in rows}
        for gid in list(self.history):
            if gid not in active:del self.history[gid]
        result=[]
        for row in rows:
            r=dict(row);r["reasons"]=list(row["reasons"])
            gid=r["game_id"];h=self.history[gid];t=elapsed(r)
            if t is None:result.append(r);continue
            a,b=r["away_score"],r["home_score"]
            if h:
                prev=h[-1]
                if now<prev[0] or now-prev[0]>45 or t<prev[1] or a<prev[2] or b<prev[3]:
                    h.clear()
            h.append((now,t,a,b))
            while h and (t-h[0][1]>300 or now-h[0][0]>600 or len(h)>64):h.popleft()
            bonus=0;signals=[]
            away,home=r["matchup"].split(" @ ",1)
            # The last score change must be recent; duplicate polls must not renew old events.
            changes=[cur[0] for prev,cur in zip(h,list(h)[1:]) if cur[2:]!=prev[2:]]
            if not changes or now-changes[-1]>90:
                r["momentum_bonus"]=0;r["base_score"]=r["score"]
                result.append(r);continue
            for old_at,old_t,oa,ob in h:
                dt=t-old_t
                if dt<30 or dt>300 or now-old_at>180:continue
                for team,scored,allowed,old_deficit,new_deficit in (
                    (away,a-oa,b-ob,ob-oa,b-a),
                    (home,b-ob,a-oa,oa-ob,a-b)):
                    if dt<=180 and scored>=8 and scored-allowed>=8 and abs(a-b)<=15:
                        # Describe observed scoring differential, not unobserved event order.
                        if not any(x[0]=="surge" and x[1]==team for x in signals):
                            signals.append(("surge",team,scored,allowed))
                        bonus=max(bonus,8)
                    if old_deficit>=12 and old_deficit-new_deficit>=10 and -5<=new_deficit<=5:
                        if not any(x[0]=="comeback" and x[1]==team for x in signals):
                            signals.append(("comeback",team,old_deficit,new_deficit))
                        bonus=max(bonus,12)
            for kind,team,x,y in signals:
                if kind=="surge":r["reasons"].append(f"{team}: {x}–{y} scoring surge in observed window")
                else:r["reasons"].append(f"{team}: erased most of a {x}-point deficit in observed window")
            r["momentum_bonus"]=bonus
            r["base_score"]=r["score"]
            r["score"]=round(min(100,r["score"]+bonus),1)
            result.append(r)
        return sorted(result,key=lambda r:(-r["score"],r["game_id"]))

if __name__=="__main__":
    import unittest
    def row(a,b,c):
        return dict(game_id=1,matchup="ATL @ BOS",period=4,clock=c,away_score=a,home_score=b,score=70,reasons=[],critical=False)
    class Test(unittest.TestCase):
        def test_comeback(self):
            m=Momentum()
            m.update([row(80,94,"8:00")],0)
            m.update([row(86,94,"7:30")],15)
            r=m.update([row(94,96,"7:00")],30)[0]
            self.assertEqual(r["momentum_bonus"],12)
            self.assertEqual(r["score"],82)
        def test_gap_and_correction(self):
            m=Momentum();m.update([row(80,94,"8:00")],0)
            self.assertEqual(m.update([row(94,96,"7:00")],46)[0]["momentum_bonus"],0)
            self.assertEqual(m.update([row(93,96,"6:30")],60)[0]["momentum_bonus"],0)
            m.update([],75)
            self.assertEqual(m.update([row(99,100,"5:00")],90)[0]["momentum_bonus"],0)
        def test_no_blowout_boost(self):
            m=Momentum();m.update([row(50,90,"8:00")],0)
            self.assertEqual(m.update([row(60,90,"7:00")],15)[0]["momentum_bonus"],0)
        def test_wall_clock_expiry(self):
            m=Momentum();m.update([row(80,94,"8:00")],0)
            r=m.update([row(94,96,"7:00")],15)[0]
            self.assertEqual(r["momentum_bonus"],12)
            for now in (45,75,105):
                m.update([row(94,96,"7:00")],now)
            r=m.update([row(94,96,"7:00")],106)[0]
            self.assertEqual(r["momentum_bonus"],0)
            self.assertEqual(r["score"],70)
        def test_reversed_comeback(self):
            m=Momentum();m.update([row(80,94,"8:00")],0)
            self.assertEqual(m.update([row(94,96,"7:00")],15)[0]["momentum_bonus"],12)
            self.assertEqual(m.update([row(94,112,"6:00")],30)[0]["momentum_bonus"],0)
    unittest.main()
