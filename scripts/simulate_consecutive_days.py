"""Consecutive service-day model of shared UTC admissions, not a provider load test."""
from collections import defaultdict
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
import math
from simulate_daily_capacity import Game,delay,budget_delay,CAP,SHARED
ET=ZoneInfo("America/New_York")
UTC=timezone.utc

def simulate(start,games,background=80,overhead=5,adaptive=True):
    usage=defaultdict(int); refused=defaultdict(int); details=[]
    # Each service day has two hypothetical pregame batches at 9am and 1pm ET.
    # Schedule background demand at fixed times, pessimistically reserving its slots.
    for i,slate in enumerate(games):
        day=start+timedelta(days=i)
        for hour in (9,13):
            utc_day=day.replace(hour=hour).astimezone(UTC).date()
            usage[utc_day]+=background
    for i,slate in enumerate(games):
        day=start+timedelta(days=i)
        opening=day.replace(hour=12).astimezone(UTC)
        closing=(day+timedelta(days=1)).replace(hour=4).astimezone(UTC)
        duration=(closing-opening).total_seconds()
        t=0; dispatched=0; max_active_gap=0; last_active=None; denied_active=0
        while t<duration and dispatched<CAP:
            stamp=opening+timedelta(seconds=t)
            key=stamp.date()
            minute=t/60
            active=any(g.tip<=minute<g.tip+g.duration for g in slate)
            if usage[key]>=SHARED:
                refused[key]+=1
                if active: denied_active+=1
                t+=60
                continue
            usage[key]+=1; dispatched+=1
            if active:
                if last_active is not None: max_active_gap=max(max_active_gap,t-last_active)
                last_active=t
            else: last_active=None
            base=delay(slate,minute)
            critical=any(g.tip+g.duration-5<=minute<g.tip+g.duration for g in slate)
            remain=min(CAP-dispatched,SHARED-usage[key])
            interval=budget_delay(base,remain,duration-t,critical) if adaptive else base
            t+=math.ceil((interval+overhead)/5)*5
        details.append((dispatched,denied_active,int(max_active_gap),t>=duration))
    return dict(usage),dict(refused),details

def main():
    heavy=[Game(t,180) for t in range(0,840,60)]
    busy=[Game(t) for t in range(60,661,60)]
    typical=[Game(t) for t in (360,390,420,480,540,600)]
    for label,start in (("winter",datetime(2026,12,13,tzinfo=ET)),("summer",datetime(2027,7,1,tzinfo=ET))):
        for label2,slates in (("typical/busy/heavy",[typical,busy,heavy]),("three heavy days",[heavy]*3)):
            for overhead in (0,5):
                used,denied,details=simulate(start,slates,overhead=overhead)
                print(f"{label} {label2} overhead={overhead}: UTC usage={used}; denied={denied}; days (dispatches, active denials, max active gap s, reached cutoff)={details}")
                assert max(used.values())<=SHARED
                assert not denied and all(x[3] for x in details), "coverage capacity failure"
    print("PASS: consecutive-day modeled capacity and UTC accounting")
if __name__=="__main__":main()
