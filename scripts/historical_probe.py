"""Bounded historical diagnostic. Aggregate output only; no raw data persisted."""
import os,json,urllib.request,urllib.parse,datetime,re
from api_admission import admit
def get(path,params):
    admit()
    req=urllib.request.Request("https://api.balldontlie.io/v1/"+path+"?"+urllib.parse.urlencode(params),headers={"Authorization":os.environ["BALLDONTLIE_API_KEY"]})
    with urllib.request.urlopen(req,timeout=20) as r: return json.load(r)
def normalize(raw,g):
    data=raw.get("data")
    if not isinstance(data,list) or not data or raw.get("meta",{}).get("next_cursor") is not None: raise ValueError("incomplete plays")
    out=[]; last_order=-1; last_at=-1
    for p in data:
        if p.get("game_id")!=g["id"] or type(p.get("order")) is not int or p["order"]<=last_order: raise ValueError("identity/order")
        last_order=p["order"]
        if not isinstance(p.get("wallclock"),str): raise ValueError("missing wallclock")
        at=datetime.datetime.fromisoformat(p["wallclock"].replace("Z","+00:00")).timestamp()
        if at<last_at: raise ValueError("wallclock reversed")
        last_at=at
        h,a,period=p.get("home_score"),p.get("away_score"),p.get("period")
        if not all(type(v) is int and v>=0 for v in (h,a,period)): raise ValueError("invalid score")
        c=p.get("clock")
        if c is None: continue
        if not isinstance(c,str): raise ValueError("clock type")
        m=re.fullmatch(r"(\d{1,2}):(\d{2})",c)
        if m and int(m[2])<60: seconds=int(m[1])*60+int(m[2])
        elif re.fullmatch(r"\d+\.\d+",c): seconds=float(c)
        else: raise ValueError("clock format")
        if not 0<=seconds<=(300 if period>4 else 720) or period<1: raise ValueError("clock bounds")
        if seconds==0: continue
        obs=dict(at=at,game_id=g["id"],period=period,remaining=max(1,int(seconds)),home_score=h,away_score=a)
        if out and at==out[-1]["at"]: out[-1]=obs
        else: out.append(obs)
    if not out or (data[-1].get("home_score"),data[-1].get("away_score"))!=(g["home_team_score"],g["visitor_team_score"]): raise ValueError("final score coverage")
    return out
def main():
    # Fixed date chosen before inspecting outcomes. Maximum 16 upstream requests.
    day="2026-12-11"
    slate=get("games",{"dates[]":day,"per_page":100})
    games=slate.get("data",[])
    if slate.get("meta",{}).get("next_cursor") is not None or len(games)>15: raise RuntimeError("slate exceeds budget")
    observations=[]; accepted=0
    for g in games:
        if g.get("status")!="Final": continue
        raw=get("plays",{"game_id":g["id"]})
        try: obs=normalize(raw,g)
        except (ValueError,TypeError,KeyError) as e:
            print("Excluded game:",str(e));continue
        # Reject corrections consistently with evaluator instead of silently rewriting history.
        if any(b["period"]<a["period"] or (b["period"]==a["period"] and b["remaining"]>a["remaining"]) or b["home_score"]<a["home_score"] or b["away_score"]<a["away_score"] for a,b in zip(obs,obs[1:])):
            print("Excluded game: corrected stream");continue
        observations.extend(obs);accepted+=1
    print(json.dumps({"date":day,"slate_games":len(games),"accepted_games":accepted,"observations":len(observations)}))
    if accepted<2: raise RuntimeError("insufficient valid games")
    import subprocess
    subprocess.run(["node","--experimental-strip-types","supabase/functions/live-collector/historical_cli.ts"],input=json.dumps(observations),text=True,check=True)
if __name__=="__main__":main()
