"""Chronological NBA Elo research. No network or production writes."""
from dataclasses import dataclass
from collections import defaultdict
from math import log, log1p
from statistics import mean

@dataclass(frozen=True)
class Policy:
    name: str
    k: float = 20
    home: float = 55
    continuity: float = 0
    margin: bool = False

POLICIES = (
    Policy("production"),
    Policy("margin", margin=True),
    Policy("margin_continuity", continuity=.75, margin=True),
    Policy("margin_continuity_home35", home=35, continuity=.75, margin=True),
)

def probability(home, away, advantage=55):
    return 1/(1+10**((away-home-advantage)/400))

def update(home, away, hs, vs, policy):
    p=probability(home,away,policy.home)
    y=int(hs>vs)
    multiplier=1.0
    if policy.margin:
        # Diminishing returns and correction for expected favorite wins.
        winner_gap=(home+policy.home-away)*(1 if y else -1)
        multiplier=log1p(abs(hs-vs))*2.2/max(1.0,2.2+.001*winner_gap)
        multiplier=min(3.0,multiplier)
    delta=policy.k*multiplier*(y-p)
    return home+delta,away-delta

def replay(games, policy, *, return_ratings=False):
    ratings=defaultdict(lambda:1500.0)
    current=None
    seen=set()
    result=[]
    # Group by date, freeze all predictions before any same-day update.
    groups=defaultdict(list)
    for g in games:
        key=(g["season"],g["game_id"])
        if key in seen: raise ValueError("duplicate game")
        seen.add(key)
        if g["home"]==g["away"] or min(g["hs"],g["vs"])<=0 or g["hs"]==g["vs"]:
            raise ValueError("invalid final")
        groups[(g["season"],g["date"])].append(g)
    for (season,day),rows in sorted(groups.items()):
        if current!=season:
            ratings=defaultdict(lambda:1500.0,{t:1500+policy.continuity*(v-1500) for t,v in ratings.items()})
            current=season
        deltas=defaultdict(float)
        for g in sorted(rows,key=lambda x:x["game_id"]):
            h,a=g["home"],g["away"]
            p=probability(ratings[h],ratings[a],policy.home)
            y=int(g["hs"]>g["vs"])
            margin=abs(g["hs"]-g["vs"])
            result.append(dict(season=season,date=day,game_id=g["game_id"],p=p,y=y,margin=margin,balance=100*(1-2*abs(p-.5))))
            nh,na=update(ratings[h],ratings[a],g["hs"],g["vs"],policy)
            deltas[h]+=nh-ratings[h];deltas[a]+=na-ratings[a]
        for t,d in deltas.items(): ratings[t]+=d
    return (result,dict(ratings),current) if return_ratings else result

def metrics(rows):
    if not rows:return None
    groups=defaultdict(list)
    for r in rows:groups[r["date"]].append(r)
    top=[max(g,key=lambda r:(r["balance"],-r["game_id"])) for g in groups.values() if len(g)>=2]
    return dict(games=len(rows),brier=mean((r["p"]-r["y"])**2 for r in rows),
        log_loss=mean(-log(max(1e-12,r["p"] if r["y"] else 1-r["p"])) for r in rows),
        accuracy=mean(float(r["y"]==int(r["p"]>=.5)) for r in rows),
        ranked_days=len(top),top_margin=mean(r["margin"] for r in top) if top else None,
        top_close_rate=mean(r["margin"]<=5 for r in top) if top else None,
        calibration=[dict(n=len(v),predicted=mean(r["p"] for r in v),observed=mean(r["y"] for r in v)) for i in range(10) if (v:=[r for r in rows if min(9,int(r["p"]*10))==i])])

def evaluate(games):
    return {p.name:{str(s):metrics([r for r in replay(games,p) if r["season"]==s]) for s in sorted({g["season"] for g in games})} for p in POLICIES}
