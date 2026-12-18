"""Experimental availability correction to V2B. Explicit game-specific reports only.
The rating-unit coefficients and appearance half-life are hypotheses, not calibrated impacts.
"""
from datetime import timedelta
from math import isfinite
from elo_pregame_challenger import challenger
from official_availability import FACTORS

def team_adjustment(gid,tid,abbr,stars,recent,appearances,official,*,half_life=10,scale=1.5,cap=80):
    games=list(recent.get(tid,[]))[-20:]
    if len(games)<5 or len(set(games))!=len(games):return 0,[]
    weights=[2**(-i/half_life) for i in range(len(games))]
    total=0;details=[]
    for value,_,pid in sorted(stars.get(tid,[]),key=lambda x:(-x[0],x[2]))[:5]:
        record=official.get((gid,pid))
        if not record or record.get("team_id")!=tid or record.get("status") not in FACTORS or not isfinite(value):continue
        observed=sum(w for g,w in zip(reversed(games),weights) if g in appearances.get(pid,set()))/sum(weights)
        expected=FACTORS[record["status"]]
        impact=min(65,max(0,value-10)*scale)
        delta=impact*(expected-observed)
        details.append(dict(player_id=pid,status=record["status"],observed=observed,expected=expected,impact=impact,delta=delta))
        total+=delta
    return max(-cap,min(cap,total)),details

def evaluate(row,ratings,gid,home,away,team_ids,tip,now,official,published,stars,recent,appearances):
    if not published or not published<=now<tip or now-published>timedelta(minutes=90):return None
    h,a=team_ids
    ha,hd=team_adjustment(gid,h,home,stars,recent,appearances,official)
    aa,ad=team_adjustment(gid,a,away,stars,recent,appearances,official)
    if not hd and not ad:return None
    adjusted=dict(ratings)
    adjusted[home]+=ha;adjusted[away]+=aa
    base=challenger(row,ratings,home,away)
    result=challenger(row,adjusted,home,away)
    # Retain underlying team quality and existing star availability; only balance changes.
    weights={"competitive":25,"quality":15,"form":5,"close_tendency":10,"market_competitiveness":20,"star_availability":20,"pace_proxy":5}
    factors=dict(row["components"])
    factors.update(competitive=result["matchup_balance"],quality=base["team_quality"])
    result.update(model="elo-v2d-experimental",team_quality=base["team_quality"],score=round(sum(v*weights[k] for k,v in factors.items())/sum(weights[k] for k in factors),1),home_adjustment=ha,away_adjustment=aa,home_evidence=hd,away_evidence=ad,published_at=published.isoformat())
    return result
