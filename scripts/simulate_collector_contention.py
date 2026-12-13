"""Deterministic timing model, not an actual pg_cron or HTTP benchmark."""
from collections import Counter
import math
def simulate(tick, latency, phase, seconds=3600):
    due=[0,0,0]; busy=[0,0,0]; counts=Counter(); last=-100; gaps=[]; prev=None
    for t in range(seconds):
        for i,interval in enumerate((5,10,5)):
            if (t-phase[i])%tick or t<due[i] or t<busy[i]:continue
            if any(t<busy[j] or due[j]<=t+1 for j in range(i)):continue
            if t-last<1:continue
            if i and (prev is None or t-prev>30):continue
            last=t;counts[i]+=1;busy[i]=t+latency[i];due[i]=busy[i]+interval
            if i==0:
                if prev is not None:gaps.append(t-prev)
                prev=t
    return [counts[i] for i in range(3)],max(gaps,default=0)
if __name__=="__main__":
    for tick in (1,5):
        for latency in ((1,1,1),(2,3,2),(4,7,3)):
            for phase in ((0,0,0),(0,1,2)):
                counts,gap=simulate(tick,latency,phase)
                print(f"tick={tick}s latency={latency} phase={phase}: score/player/play={counts}, max score gap={gap}s")
                assert sum(counts)<=3600 and counts[0]>0
                if not all(counts):print("FINDING: lower-priority collection starvation")
    baseline,_=simulate(5,(1,1,1),(0,0,0))
    assert baseline[1]==0 or baseline[2]==0, "expected synchronized contention risk"
    # Candidate scheduler: one-second evaluation, unchanged admission and worker delays.
    for latency in ((1,1,1),(2,3,2),(4,7,3)):
        for phase in ((0,0,0),(0,1,2)):
            counts,gap=simulate(1,latency,phase)
            assert all(counts), "candidate starvation"
            assert gap<=10, "score freshness regression"
            assert counts[1]>=180, "player throughput below 180/hour"
            assert counts[2]>=180, "aggregate play throughput below 180/hour"
    print("PASS: candidate one-second evaluation meets modeled aggregate throughput and score gap targets")
    print("LIMITATION: per-game play coverage, actual transport jitter, cron support and scheduler overhead remain unverified")
