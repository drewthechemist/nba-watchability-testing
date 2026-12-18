"""Frozen V2B challenger for prospective pregame scoring. No provider calls."""
from datetime import date
from math import isfinite
from elo_v2 import POLICIES, replay, probability
POLICY=POLICIES[2]
def prior_ratings(games, current_season):
    if any(g["season"]>=current_season for g in games):raise ValueError("future or current season in prior")
    _,ratings,last=replay(games,POLICY,return_ratings=True)
    if last!=current_season-1 or len(ratings)!=30:raise ValueError("prior season incomplete")
    return {t:1500+POLICY.continuity*(v-1500) for t,v in ratings.items()}

def current_ratings(prior,games,as_of):
    from collections import defaultdict
    from elo_v2 import update
    date.fromisoformat(as_of)
    if len(prior)!=30 or any(not isfinite(v) for v in prior.values()):raise ValueError("invalid prior")
    ratings=dict(prior); days=defaultdict(list); seen=set()
    for g in games:
        if g["date"]>=as_of:continue
        date.fromisoformat(g["date"])
        if g["game_id"] in seen or g["home"] not in ratings or g["away"] not in ratings or g["home"]==g["away"] or min(g["hs"],g["vs"])<=0 or g["hs"]==g["vs"]:raise ValueError("invalid current game")
        seen.add(g["game_id"]);days[g["date"]].append(g)
    for day,rows in sorted(days.items()):
        changes=defaultdict(float)
        for g in sorted(rows,key=lambda x:x["game_id"]):
            h,a=g["home"],g["away"]
            nh,na=update(ratings[h],ratings[a],g["hs"],g["vs"],POLICY)
            changes[h]+=nh-ratings[h];changes[a]+=na-ratings[a]
        for t,d in changes.items():ratings[t]+=d
    return ratings

def challenger(row,ratings,home,away):
    p=probability(ratings[home],ratings[away],POLICY.home)
    balance=100*(1-2*abs(p-.5))
    quality=max(0,min(100,50+(ratings[home]+ratings[away]-3000)/8))
    # Preserve all unrelated components and their original weights.
    weights={"competitive":25,"quality":15,"form":5,"close_tendency":10,"market_competitiveness":20,"star_availability":20,"pace_proxy":5}
    factors=dict(row["components"])
    if not {"competitive","quality"}<=factors.keys() or not factors.keys()<=weights.keys():raise ValueError("invalid components")
    factors.update(competitive=balance,quality=quality)
    score=sum(v*weights[k] for k,v in factors.items())/sum(weights[k] for k in factors)
    return dict(model="elo-v2b",home_probability=p,home_elo=ratings[home],away_elo=ratings[away],matchup_balance=balance,team_quality=quality,score=round(score,1))
