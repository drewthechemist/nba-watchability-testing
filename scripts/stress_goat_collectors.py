"""Seeded stress model, not a hosted benchmark. One admission per simulated second."""
import random
from collections import Counter
def run(seed, hours=16, outage=False, initial=0):
    rng=random.Random(seed)
    due=[0,0,0]; busy=[0,0,0]; counts=Counter(); failures=Counter()
    last_score=None; healthy_gaps=[]; used=initial; longest_outage_gap=0
    seconds=hours*3600
    for t in range(seconds):
        down=outage and (7200<=t<7380 or 21600<=t<21900)
        # Model background requests as admissions, not additional uncontrolled traffic.
        if t%360==359 and used<30000 and due[0]>t+1 and t>=busy[0]:
            used+=1;counts[3]+=1;continue
        for i,interval in enumerate((5,10,5)):
            if t<due[i] or t<busy[i]:continue
            if any(t<busy[j] or due[j]<=t+1 for j in range(i)):continue
            if i and (last_score is None or t-last_score>30):continue
            remaining=30000-used
            reserve=1160+(seconds-t+4)//5+(seconds-t+9)//10
            if remaining<=0 or (i==1 and remaining<=1000) or (i==2 and remaining<=reserve):continue
            used+=1
            latency=rng.randint(1,(4,7,3)[i])
            busy[i]=t+latency
            if down:
                failures[i]+=1;due[i]=busy[i]+60
            else:
                counts[i]+=1;due[i]=busy[i]+interval
                if i==0:
                    if last_score is not None:
                        gap=t-last_score
                        if gap<=10:healthy_gaps.append(gap)
                        else:longest_outage_gap=max(longest_outage_gap,gap)
                    last_score=t
            break
    assert used<=30000
    assert used-initial==sum(counts.values())+sum(failures.values())
    return dict(counts),dict(failures),used,max(healthy_gaps,default=0),longest_outage_gap
if __name__=="__main__":
    for seed in range(5):
        for outage in (False,True):
            c,f,u,g,long=run(seed,outage=outage)
            print(f"seed={seed} outage={outage} successes={c} failures={f} used={u} healthy_max_gap={g} long_gap={long}")
            assert c.get(0,0)>0 and c.get(1,0)>0 and c.get(2,0)>0
            if not outage:assert long==0
            else:assert f.get(0,0)>0 and long<420
    c,f,u,g,long=run(0,hours=2,initial=28000)
    assert c.get(2,0)==0 and u<=30000
    print("PASS: seeded stress model, outage recovery and optional budget suppression")
    print("LIMITATION: assumes same-second dispatch/admission, no queue overhead, continuous active slate and one budget day")
