"""Live Intensity: transparent, provisional situational ratings and switch advice."""
import re,math
from datetime import datetime
def clock(v,period=None):
    if not isinstance(v,str): return None
    q=re.fullmatch(r"\s*Q([1-4])\s+(.+?)\s*",v)
    if q:
        if period is not None and int(q[1])!=period:return None
        v=q[2]
    m=re.fullmatch(r"\s*(\d{0,2}):(\d{2}(?:\.\d+)?)\s*",v)
    if m and float(m[2])<60: return 60*int(m[1] or 0)+float(m[2])
    m=re.fullmatch(r"PT(?:(\d+)M)?(\d+(?:\.\d+)?)S",v)
    if m and float(m[2])<60: return 60*int(m[1] or 0)+float(m[2])
    return None
def live(g):
    state=str(g.get("status_state") or "").lower()
    status=str(g.get("status") or "").lower()
    if g.get("postponed") or any(x in status for x in ("final","cancel","suspend","postpon")) or state in ("final","post","completed","cancelled","canceled","suspended","postponed"): return False
    return state in ("live","in","in_progress","inprogress") or (isinstance(g.get("period"),int) and g["period"]>0 and (clock(g.get("time"),g.get("period")) is not None or "halftime" in status))
def clamp(x): return max(0,min(100,x))
def rating(g):
    h,a,p,c=g.get("home_team_score"),g.get("visitor_team_score"),g.get("period"),clock(g.get("time"),g.get("period"))
    if not live(g) or not all(type(v) is int for v in (h,a,p)) or min(h,a)<0 or p<1 or c is None or c<=0 or c>(300 if p>4 else 720): return None
    if "halftime" in str(g.get("status") or "").lower(): return None
    margin=abs(h-a)
    elapsed=1 if p>4 else (p-1+(720-c)/720)/4
    # A close fourth quarter is more actionable than a tied first quarter.
    urgency=25+75*elapsed**2
    closeness=clamp(100-100*margin/(10+20*(1-elapsed)))
    score=.65*closeness+.35*urgency
    if p<4: score=min(score,78)
    if p>=4 and margin>=20: score=min(score,20)
    if p>=4 and c<=120 and margin<=3: score=max(score,95)
    elif p>=4 and c<=300 and margin<=5: score=max(score,85)
    if p>4 and margin<=5: score=max(score,90)
    reasons=[]
    if p>4: reasons.append("Overtime")
    elif p==4 and c<=120: reasons.append("Final two minutes")
    elif p==4 and c<=300: reasons.append("Late fourth quarter")
    if margin<=3: reasons.append("One-possession game")
    elif margin<=6: reasons.append("Two-possession game")
    if not reasons: reasons.append("Game in progress")
    return {"game_id":g["id"],"matchup":g["visitor_team"]["abbreviation"]+" @ "+g["home_team"]["abbreviation"],"score":round(clamp(score),1),"period":p,"clock":g["time"],"home_score":h,"away_score":a,"reasons":reasons,"critical":p>=4 and c<=120 and margin<=3}
def recommend(rows,previous=None,age_seconds=0):
    """Previous state is per viewer/session. Two polls plus 12-point advantage; urgent exceptions."""
    if not isinstance(age_seconds,(int,float)) or not math.isfinite(age_seconds) or age_seconds<0 or age_seconds>45:
        return {"action":"unavailable","reason":"Feed stale or unavailable","state":None}
    ordered=sorted(rows,key=lambda r:(-r["score"],r["game_id"]))
    if not ordered: return {"action":"unavailable","reason":"No scorable live games","state":None}
    top=ordered[0]; prev=previous or {}; current=next((r for r in ordered if r["game_id"]==prev.get("current")),None)
    def result(action,chosen,reason,candidate=None,count=0):
        return {"action":action,"game_id":chosen["game_id"],"reason":reason,"state":{"current":chosen["game_id"],"candidate":candidate,"count":count}}
    if current is None: return result("tune_in",top,"Highest available live rating")
    if current["game_id"]==top["game_id"]: return result("stay",current,"Current game leads")
    advantage=top["score"]-current["score"]
    if top["critical"] and not current["critical"] and advantage>=8: return result("switch",top,"Urgent close finish")
    if advantage<12 or top["score"]<80 or current["critical"]: return result("stay",current,"No clear upgrade")
    count=prev.get("count",0)+1 if prev.get("candidate")==top["game_id"] else 1
    if count>=2: return result("switch",top,"Sustained excitement advantage")
    return result("stay",current,"Checking whether the advantage persists",top["game_id"],count)
if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def game(self,**kw):
            g=dict(id=1,status_state="live",period=4,time="1:00",home_team_score=100,visitor_team_score=98,home_team={"abbreviation":"CLE"},visitor_team={"abbreviation":"BOS"})
            g.update(kw);return g
        def test_rating(self):
            self.assertGreaterEqual(rating(self.game())["score"],95)
            self.assertLessEqual(rating(self.game(visitor_team_score=70))["score"],20)
            self.assertLessEqual(rating(self.game(period=1))["score"],78)
            for kw in (dict(status="Final"),dict(time="0:00"),dict(status="Halftime"),dict(period=0),dict(time="13:00"),dict(postponed=True)):
                self.assertIsNone(rating(self.game(**kw)))
        def test_provider_clock(self):
            self.assertEqual(clock("Q4 4:23",4),263)
            for raw,seconds in [("Q4 :59.0",59),("Q4 :48.2",48.2),("Q4 :29.4",29.4),("Q4 :05.3",5.3),("Q4 :00.0",0)]:
                self.assertEqual(clock(raw,4),seconds)
                r=rating(self.game(time=raw))
                if seconds: self.assertTrue(r["critical"])
                else: self.assertIsNone(r)
            self.assertIsNone(clock("Q4 :60.0",4))
            self.assertEqual(clock("Q3 3:20",3),200)
            self.assertIsNone(clock("Q3 3:20",4))
            self.assertIsNone(rating(self.game(time="Q3 3:20")))
            self.assertIsNotNone(rating(self.game(time="Q4 4:23")))
            self.assertIsNone(rating(self.game(period=2,time="Half")))
        def test_switch(self):
            a=dict(game_id=1,score=65,critical=False);b=dict(game_id=2,score=86,critical=False)
            first=recommend([a,b],{"current":1})
            self.assertEqual(first["action"],"stay")
            self.assertEqual(recommend([a,b],first["state"])["action"],"switch")
            self.assertEqual(recommend([a,b],first["state"],46)["action"],"unavailable")
            b["critical"]=True
            self.assertEqual(recommend([a,b],{"current":1})["action"],"switch")
    unittest.main()
