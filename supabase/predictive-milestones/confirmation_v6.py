"""Frozen V6 confirmation experiment: train-selected, no model refit."""
import json,itertools
import numpy as np
from train_v4 import ROOT,load,extract
from refine_v4 import project
from stage_policy_v4 import prepare,measure,scores
from remaining_points_v6 import labels,tail

def predict(data,bundle):
    x=project(data[0]);m=bundle["count_model"]
    mu=np.maximum(np.exp(np.clip(((x[:,m["features"]]-m["mean"])/m["scale"])@m["coef"]+m["intercept"],-700,700)),.001)
    t=np.asarray(data[3]);current=np.rint(data[0][:,0]*50).astype(int)
    p=tail(mu,current,t,[np.asarray(r) for r in bundle["residual_groups"]])
    q=scores(data[0],bundle["logistic_model"])
    return p,q

def confirm(data,p,q,policy,agreement,streak):
    t=np.asarray(data[3]);mix=(p+q)/2
    cut=np.where(t<24,policy[0],np.where(t<36,policy[1],policy[2]))
    # A component-model floor prevents a single optimistic model from
    # dominating. Consecutive distinct game-minute observations required.
    ok=(mix>=cut)&(np.minimum(p,q)>=agreement*cut)
    eligible=np.zeros(len(t),dtype=bool);history={}
    for i,k in enumerate(data[2]):
        prev,n=history.get(k,(-100.,0))
        n=(n+1 if 0<t[i]-prev<=1.5 else 1) if ok[i] else 0
        history[k]=(t[i],n)
        eligible[i]=n>=streak
    return measure(prepare(data,eligible.astype(float)),(.5,)*3)

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    b=json.loads((ROOT/"v6-inference-bundle.json").read_text())
    if b["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive mismatch")
    prior={};a=extract(g1,prior);v=extract(g2,prior)
    pa,qa=predict(a,b);pv,qv=predict(v,b)
    policy=b["candidate_policy"]["thresholds"]
    if b["candidate_policy"]["count_weight"]!=.5 or policy!=[.7,.7,.25]:raise ValueError("unexpected frozen policy")
    baseline=confirm(v,pv,qv,policy,0,1)
    if (baseline["true_alerts"],baseline["false_alerts"])!=(17,12):raise ValueError("frozen baseline mismatch")
    # Test agreement and short persistence without tuning model weights.
    candidates=[];n=0
    for fourth,agreement,streak in itertools.product((.20,.25,.30), (0,.25,.5,.75,1.), (1,2)):
        cut=(.7,.7,fourth)
        r=confirm(a,pa,qa,cut,agreement,streak);n+=1
        if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:
            candidates.append((cut,agreement,streak,r))
    if not candidates:raise ValueError("no feasible training policy")
    cut,agreement,streak,r=max(candidates,key=lambda x:(x[3]["precision"],x[3]["recall"],x[3]["mean_sampled_lead"]))
    result={"tested":n,"eligible":len(candidates),"baseline_validation":baseline,"selected":{"thresholds":cut,"agreement":agreement,"consecutive_samples":streak},"training":r,"validation":confirm(v,pv,qv,cut,agreement,streak),"limitations":["Reused historical development season; not independent validation.","Persistence uses sampled game time, not live elapsed time.","Only 20 positive training games; no deployment."]}
    (ROOT/"v6-confirmation-report.json").write_text(json.dumps(result,indent=2));print(json.dumps(result))
if __name__=="__main__":main()
