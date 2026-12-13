"""Derived, spoiler-free replay ratings from completed game records.
Ratings are retrospective entertainment proxies, not validated viewer preferences.
"""
import math
def num(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) and x>=0
def clamp(x): return max(0,min(100,x))
def replay(g):
    if g.get("postponed") or str(g.get("status","")).lower()!="final": return None
    h,a=g.get("home_team_score"),g.get("visitor_team_score")
    if not all(map(num,(h,a))) or min(h,a)<=0 or h==a: return None
    final_margin=abs(h-a)
    parts={"competitive_finish":clamp(100-4*final_margin)}
    weights={"competitive_finish":55}
    quarters=[(g.get(f"home_q{i}"),g.get(f"visitor_q{i}")) for i in range(1,5)]
    if all(num(v) for q in quarters for v in q):
        sh=sa=0; margins=[]
        for x,y in quarters:
            sh+=x; sa+=y; margins.append(abs(sh-sa))
        if sh<=h and sa<=a and (sh==sa or (sh==h and sa==a)):
            parts["sustained_competitiveness"]=sum(clamp(100-4*m) for m in margins[:3])/3
            weights["sustained_competitiveness"]=30
    p=g.get("period")
    if isinstance(p,int) and p>=4:
        parts["extended_drama"]=100 if p>4 else 0
        weights["extended_drama"]=15
    value=sum(parts[k]*weights[k] for k in weights)/sum(weights.values())
    # No final score, margin, outcome, overtime flag or explanatory components in public feed.
    return {"game_id":g["id"],"matchup":g["visitor_team"]["abbreviation"]+" @ "+g["home_team"]["abbreviation"],"date":g["date"][:10],"score":round(value,1),"coverage_weight":sum(weights.values())}
def rank(games):
    rows=[r for g in games if (r:=replay(g)) is not None]
    return sorted(rows,key=lambda r:(-r["score"],r["game_id"]))
if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def game(self,**kw):
            return dict(id=1,date="2026-12-12",status="Final",home_team={"abbreviation":"CLE"},visitor_team={"abbreviation":"BOS"},home_team_score=100,visitor_team_score=98,**kw)
        def test_rating(self):
            close=replay(self.game())
            blowout=self.game(); blowout["visitor_team_score"]=70
            self.assertGreater(close["score"],replay(blowout)["score"])
            self.assertEqual(set(close),{"game_id","matchup","date","score","coverage_weight"})
            self.assertEqual(close["coverage_weight"],55)
        def test_exclusions(self):
            for change in ({"postponed":True},{"status":"Halftime"},{"home_team_score":None},{"visitor_team_score":100}):
                g=self.game(); g.update(change); self.assertIsNone(replay(g))
        def test_quarters(self):
            g=self.game(period=4,home_q1=25,home_q2=25,home_q3=25,home_q4=25,visitor_q1=25,visitor_q2=25,visitor_q3=25,visitor_q4=23)
            self.assertEqual(replay(g)["coverage_weight"],100)
            g["home_q1"]=99
            self.assertEqual(replay(g)["coverage_weight"],70)
    unittest.main()
