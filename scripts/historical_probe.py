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
    out=[]; last_order=-1; last_at=-1; reversals=0; max_reversal=0
    for p in data:
        if p.get("game_id")!=g["id"] or type(p.get("order")) is not int or p["order"]<=last_order: raise ValueError("identity/order")
        last_order=p["order"]
        if not isinstance(p.get("wallclock"),str): raise ValueError("missing wallclock")
        stamp=datetime.datetime.fromisoformat(p["wallclock"].replace("Z","+00:00"))
        if stamp.tzinfo is None: raise ValueError("missing timezone")
        at=stamp.timestamp()
        if at<last_at:
            reversals+=1; max_reversal=max(max_reversal,last_at-at)
            # Delay out-of-order events, never move an event earlier than its reported time.
            if last_at-at>5: raise ValueError("wallclock reversal exceeds 5 seconds")
            at=last_at
        last_at=at
        h,a,period=p.get("home_score"),p.get("away_score"),p.get("period")
        if not all(type(v) is int and v>=0 for v in (h,a,period)): raise ValueError("invalid score")
        c=p.get("clock")
        if c is None: continue
        if not isinstance(c,str): raise ValueError("clock type")
        m=re.fullmatch(r"(\d{0,2}):(\d{2}(?:\.\d+)?)",c)
        if m and float(m[2])<60: seconds=int(m[1] or 0)*60+float(m[2])
        elif re.fullmatch(r"\d+\.\d+",c): seconds=float(c)
        else: raise ValueError("clock format")
        if not 0<=seconds<=(300 if period>4 else 720) or period<1: raise ValueError("clock bounds")
        if seconds==0: continue
        obs=dict(at=at,game_id=g["id"],period=period,remaining=max(1,int(seconds)),home_score=h,away_score=a)
        if out and at==out[-1]["at"]: out[-1]=obs
        else: out.append(obs)
    if not out or (data[-1].get("home_score"),data[-1].get("away_score"))!=(g["home_team_score"],g["visitor_team_score"]): raise ValueError("final score coverage")
    print(json.dumps({"timestamp_reversals":reversals,"max_reversal_seconds":round(max_reversal,3)}))
    return out
def main():
    # Diagnose one predetermined game only. Do not retry the full slate.
    day="2026-12-10"
    slate=get("games",{"dates[]":day,"per_page":100})
    games=sorted((g for g in slate.get("data",[]) if g.get("status")=="Final"),key=lambda g:g["id"])
    if not games: raise RuntimeError("no completed games")
    g=games[0]
    raw=get("plays",{"game_id":g["id"]})
    from collections import Counter
    counts=Counter(); maxima={}; prior={}; previous_order=-1
    for p in raw.get("data",[]):
        counts["plays"]+=1
        order=p.get("order")
        if type(order) is not int or order<=previous_order: counts["order_errors"]+=1
        if type(order) is int: previous_order=order
        try:
            stamp=datetime.datetime.fromisoformat(p["wallclock"].replace("Z","+00:00"))
            if stamp.tzinfo is None: raise ValueError()
            at=stamp.timestamp()
        except (ValueError,TypeError,KeyError,AttributeError):
            counts["missing_or_invalid_timestamp"]+=1;continue
        for group in ["all"]+(["scoring"] if p.get("scoring_play") is True else []):
            counts[group+"_timestamp_count"]+=1
            if group in prior and at<prior[group]:
                delta=prior[group]-at
                counts[group+"_reversals"]+=1
                if delta>5: counts[group+"_reversals_over_5s"]+=1
                maxima[group]=max(maxima.get(group,0),delta)
            prior[group]=max(prior.get(group,at),at)
    print(json.dumps({"date":day,"slate_games":len(games),"games_probed":1,"counts":dict(counts),"max_reversal_seconds":maxima,"historical_comparison":"blocked pending timestamp validation"},sort_keys=True))
    if not counts["plays"]: raise RuntimeError("no plays")
if __name__=="__main__":main()
