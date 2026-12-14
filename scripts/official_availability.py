"""Game-specific official availability challenger; not a public feed."""
from datetime import timedelta
from availability_adjustment import adjustment,probability
FACTORS={"out":0,"doubtful":.15,"questionable":.5,"probable":.85,"available":1}
def reason_category(reason):
    # Only explicit NBA injury/illness category is called injury-related.
    prefix=reason.split("-",1)[0].strip().casefold()
    if prefix=="injury/illness":return "injury_or_illness"
    if prefix=="rest":return "rest"
    if prefix.startswith("g league") or prefix.startswith("g-league"):return "g_league"
    return "other_or_unspecified"
from star_power_formula import LEGACY, score as star_score

def evaluate(gid,tip,now,official,published,source,team_ids,stars,recent,appearances,elos,factors,weights,model=LEGACY):
    if not published or not published<=now<tip or now-published>timedelta(minutes=90):return None
    h,a=team_ids
    selected={};notes=[];top=[];matched=0
    for tid in (h,a):
        ranked=sorted(stars.get(tid,[]),key=lambda x:(-x[0],x[2]))
        selected[tid]=[]
        for i,(v,f,pid) in enumerate(ranked[:3]):
            r=official.get((gid,pid))
            if r and r["status"] in FACTORS:
                f=FACTORS[r["status"]];matched+=1
                selected[tid].append((v,f,pid))
                if i<2 and r["status"]!="available":
                    notes.append({"name":r["name"],"team":r["team"],"status":r["status"],"category":reason_category(r.get("reason","")),"published_at":published.isoformat(),"source_url":source,"game_specific":True})
            if i<2:top.append((v,f,pid))
    if not matched:return None
    ha,aa=(adjustment(selected,recent,appearances,t) for t in (h,a))
    p=probability(elos[h],elos[a],ha,aa)
    updated=dict(factors)
    updated["competitive"]=100*(1-2*abs(p-.5))
    if "star_availability" in updated and len(top)==4:
        updated["star_availability"]=star_score(top,model)
    return {"score":round(sum(updated[k]*w for k,w in weights.items())/sum(weights.values()),1),"matched_top_players":matched,"notes":notes,"components":{k:round(v,2) for k,v in updated.items()},"published_at":published.isoformat()}
if __name__=="__main__":
    import unittest
    from datetime import datetime,timezone
    class Test(unittest.TestCase):
        def test_precedence_and_scope(self):
            now=datetime.now(timezone.utc);tip=now+timedelta(hours=1)
            r={"name":"Test Star","team":"Test Team","status":"out","reason":"Injury/Illness - knee"}
            args=(1,tip,now,{(1,10):r},now,"source",(1,2),{1:[(30,1,10),(20,1,11)],2:[(30,1,20),(20,1,21)]},{1:list(range(10)),2:list(range(10))},{10:set(range(10))},{1:1500,2:1500},{"competitive":90,"star_availability":66},{"competitive":25,"star_availability":20})
            result=evaluate(*args)
            self.assertEqual(result["notes"][0]["category"],"injury_or_illness")
            self.assertEqual(result["components"]["star_availability"],46.67)
            self.assertIsNone(evaluate(2,*args[1:]))
            stale=list(args);stale[4]=now-timedelta(hours=2)
            self.assertIsNone(evaluate(*stale))
        def test_categories(self):
            self.assertEqual(reason_category("Rest"),"rest")
            self.assertEqual(reason_category("Personal Reasons"),"other_or_unspecified")
            self.assertNotEqual(reason_category("G League - Two-Way"),"injury_or_illness")
    unittest.main()
