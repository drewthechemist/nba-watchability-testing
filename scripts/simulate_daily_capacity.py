"""Deterministic capacity simulation, not observed provider performance."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import math
ET=ZoneInfo("America/New_York")
DAY=datetime(2026,12,13,12,tzinfo=ET)
CAP=1500
SHARED=1800
# Illustrative two pregame refreshes, 80 admissions each; not a measured upper bound.
BACKGROUND=160
@dataclass(frozen=True)
class Game:
    tip: float
    duration: float=150
    halftime_start: float=65
    halftime_duration: float=15

def delay(games,minute):
    active=[g for g in games if g.tip<=minute<g.tip+g.duration]
    if active:
        return 60 if all(g.tip+g.halftime_start<=minute<g.tip+g.halftime_start+g.halftime_duration for g in active) else 15
    next_tip=min((g.tip-minute for g in games if g.tip>minute),default=math.inf)
    return 15 if next_tip<2 else 60 if next_tip<60 else 300

def budget_delay(base, remaining, seconds_left, critical=False):
    # Reserve one request per remaining minute plus a small safety margin.
    # This conservative horizon includes idle time; no future score knowledge.
    reserve=math.ceil(seconds_left/60)+10
    if remaining<=reserve:
        return max(base,60,math.ceil(seconds_left/max(1,remaining-2)/5)*5)
    if critical:
        return base
    if base==15:
        return max(base,min(60,math.ceil(seconds_left/max(1,remaining-10)/5)*5))
    return base

def simulate(games,cap=CAP,overhead=5,adaptive=False):
    # 5s cron quantization; assume provider/DB processing takes overhead seconds.
    t=0; count=0; active_missed=0; by_utc={}; exhausted_at=None
    while t<16*3600:
        minute=t/60
        active=any(g.tip<=minute<g.tip+g.duration for g in games)
        if count>=cap:
            exhausted_at=minute
            active_missed=sum(any(g.tip<=m<g.tip+g.duration for g in games) for m in range(math.ceil(minute),960))
            break
        count+=1
        day=(DAY+timedelta(seconds=t)).astimezone(timezone.utc).date().isoformat()
        by_utc[day]=by_utc.get(day,0)+1
        base=delay(games,minute)
        # Synthetic critical window: last five minutes of a subset of games.
        critical=any(g.tip+g.duration-5<=minute<g.tip+g.duration for g in games)
        interval=budget_delay(base,cap-count,16*3600-t,critical) if adaptive else base
        t+=math.ceil((interval+overhead)/5)*5
    return count,active_missed,by_utc,exhausted_at

def main():
    scenarios={
      "Off day":[],
      "Three simultaneous evening games":[Game(420)]*3,
      "Typical staggered evening":[Game(t) for t in (360,390,420,480,540,600)],
      "Busy weekend":[Game(t) for t in (60,120,180,240,300,360,420,480,540,600,660)],
      "Long continuous slate":[Game(t,180) for t in range(0,840,60)],
    }
    for name,games in scenarios.items():
        ideal=simulate(games,cap=10000,overhead=0)
        normal=simulate(games)
        fast=simulate(games,overhead=0)
        utc_peak=max(normal[2].values(),default=0)+BACKGROUND
        # A UTC day can also contain the prior service day's tail.
        print(f"{name}: unconstrained 15s-policy demand={ideal[0]}; modeled dispatches={normal[0]}; active minutes missed={normal[1]}; zero-overhead missed={fast[1]}; illustrative UTC subtotal={utc_peak}; exhaustion minute={normal[3]}")
        paced=simulate(games,adaptive=True)
        paced_fast=simulate(games,overhead=0,adaptive=True)
        print(f"  Budget-aware: dispatches={paced[0]}; active minutes missed={paced[1]}; zero-overhead dispatches={paced_fast[0]}; zero-overhead missed={paced_fast[1]}")
        assert normal[0]<=CAP
        assert paced[1]==0 and paced_fast[1]==0, "adaptive policy exhausted early"
    assert simulate([])[0]<200
    assert simulate([Game(420)]*3)[1]==0
    assert simulate(scenarios["Long continuous slate"],overhead=0)[1]>0
    print("PASS: baseline exhaustion exposed; adaptive coverage preserved across synthetic scenarios")
if __name__=="__main__":main()
