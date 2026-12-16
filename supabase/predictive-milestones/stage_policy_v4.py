"""Evaluate stage-dependent alert policies on frozen V4-B.
Select on 2023-24 only; 2024-25 remains a reused development season.
No refit, no external data, no production changes.
"""
import json,itertools
import numpy as np
from train_v4 import ROOT,load,extract
from refine_v4 import project

def scores(x,m):
    z=((project(x)-m["mean"])/m["scale"])@m["coef"]+m["intercept"]
    return 1/(1+np.exp(-np.clip(z,-700,700)))

def prepare(data,p):
    _,_,keys,times,actual,reached=data
    ids={k:i for i,k in enumerate(dict.fromkeys(keys))}
    for k in actual:
        if k not in ids:ids[k]=len(ids)
    ix=np.array([ids[k] for k in keys]);t=np.array(times)
    hit=np.zeros(len(ids),dtype=bool)
    crossing=np.full(len(ids),np.nan)
    for k in actual:hit[ids[k]]=True
    for k,v in reached.items():
        if k in ids:crossing[ids[k]]=v
    return ix,t,hit,crossing,p

def measure(prep,policy):
    ix,t,hit,crossing,p=prep
    cut=np.where(t<24,policy[0],np.where(t<36,policy[1],policy[2]))
    first=np.full(len(hit),np.inf)
    mask=p>=cut
    np.minimum.at(first,ix[mask],t[mask])
    alerted=np.isfinite(first);tp=alerted&hit
    lead=tp&np.isfinite(crossing)&(crossing>=first)
    delays=crossing[lead]-first[lead]
    return dict(alerts=int(alerted.sum()),true_alerts=int(tp.sum()),false_alerts=int((alerted&~hit).sum()),achieved=int(hit.sum()),precision=float(tp.sum()/max(alerted.sum(),1)),recall=float(tp.sum()/hit.sum()),lead_samples=int(lead.sum()),mean_sampled_lead=float(delays.mean()) if len(delays) else None)

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    report=json.loads((ROOT/"v4-refinement-report.json").read_text())
    if report["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive fingerprint mismatch")
    m=report["experiments"]["0.1"]
    prior={};a=extract(g1,prior);b=extract(g2,prior)
    pa=prepare(a,scores(a[0],m));pb=prepare(b,scores(b[0],m))
    base=(m["training"]["threshold"],)*3
    baseline=measure(pb,base)
    for k in ("alerts","true_alerts","false_alerts","achieved"):
        if baseline[k]!=m["validation"][k]:raise ValueError("baseline reproduction failed")
    grid=[.15,.20,.25,.30,.35,.40,.45,.50,.55,.60,.70,.80,.90]
    policies=[x for x in itertools.product(grid,repeat=3) if x[0]>=x[1]>=x[2]]+[base]
    qualified=[]
    for policy in policies:
        r=measure(pa,policy)
        if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:
            qualified.append((policy,r))
    if not qualified:raise ValueError("no feasible training policy")
    policy,r=max(qualified,key=lambda v:(v[1]["precision"],v[1]["recall"],v[1]["mean_sampled_lead"]))
    result={"policies_tested":len(policies),"eligible":len(qualified),"baseline_training":measure(pa,base),"baseline_validation":baseline,"selected_thresholds":policy,"selected_training":r,"selected_validation":measure(pb,policy),"limitations":["Thresholds selected on training only; reused development season","Sampled game-clock lead; not live delivery latency","Frozen V4-B coefficients; no refit"]}
    (ROOT/"v4-stage-policy.json").write_text(json.dumps(result,indent=2));print(json.dumps(result))
if __name__=="__main__":main()
