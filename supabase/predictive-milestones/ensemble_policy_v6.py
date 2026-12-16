"""V6 ensemble sensitivity: freeze base models, select policy on training only."""
import json,itertools
import numpy as np
from train_v4 import ROOT,load,extract
from refine_v4 import project
from stage_policy_v4 import prepare,measure,scores
from remaining_points_v6 import KEEP,labels,fit,mean_predict,fit_residuals,tail

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    v4=json.loads((ROOT/"v4-refinement-report.json").read_text())
    v6=json.loads((ROOT/"v6-count-report.json").read_text())
    if v4["sha256"]!=v6["sha256"] or v6["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive mismatch")
    prior={};a=extract(g1,prior);b=extract(g2,prior)
    x1,x2=project(a[0])[:,KEEP],project(b[0])[:,KEEP]
    y1,c1,d1=labels(g1,a);_,c2,_=labels(g2,b)
    t1,t2=np.asarray(a[3]),np.asarray(b[3])
    dates=np.unique(d1);folds=np.array_split(dates[len(dates)//2:],3)
    oof=np.full(len(y1),np.nan)
    for fold in folds:
        tr=d1<fold[0];va=np.isin(d1,fold)
        s,m=fit(x1[tr],y1[tr]);oof[va]=mean_predict(s,m,x1[va])
    cal=np.isfinite(oof)&(d1<folds[-1][0])
    groups=fit_residuals(oof[cal],y1[cal],t1[cal])
    s,m=fit(x1,y1)
    if not np.allclose(m.coef_,v6["model"]["coef"],rtol=1e-8,atol=1e-9):raise ValueError("coefficient drift")
    p1,p2=tail(mean_predict(s,m,x1),c1,t1,groups),tail(mean_predict(s,m,x2),c2,t2,groups)
    q1,q2=scores(a[0],v4["experiments"]["0.1"]),scores(b[0],v4["experiments"]["0.1"])
    baseline=measure(prepare(b,(p2+q2)/2),(.31,)*3)
    for k in ("alerts","true_alerts","false_alerts","achieved"):
        if baseline[k]!=v6["experiments"]["equal_ensemble"]["validation"][k]:raise ValueError("baseline mismatch")
    # Keep search family compact because only 20 training events exist.
    cuts=(.20,.25,.30,.31,.35,.40,.45,.50,.60,.70)
    policies=[x for x in itertools.product(cuts,repeat=3) if x[0]>=x[1]>=x[2]]
    candidates=[];count=0
    for weight in (.25,.5,.75):
        prep=prepare(a,weight*p1+(1-weight)*q1)
        for policy in policies:
            r=measure(prep,policy);count+=1
            if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:
                candidates.append((weight,policy,r))
    if not candidates:raise ValueError("no feasible policy")
    weight,policy,r=max(candidates,key=lambda v:(v[2]["precision"],v[2]["recall"],v[2]["mean_sampled_lead"]))
    result={"tested":count,"eligible":len(candidates),"baseline_validation":baseline,"selected_count_weight":weight,"selected_policy":policy,"selected_training":r,"selected_validation":measure(prepare(b,weight*p2+(1-weight)*q2),policy),"limitations":["Training policy search uses in-sample predictions; only 20 positive training games.","2024-25 reused development data; no independent holdout.","No deployment."],"sha256":v6["sha256"]}
    (ROOT/"v6-policy-report.json").write_text(json.dumps(result,indent=2))
    # Export all fitted parameters and exact empirical residual samples for deterministic inference.
    bundle={"version":"v6-research","count_model":v6["model"],"residual_groups":[r.tolist() for r in groups],"logistic_model":v4["experiments"]["0.1"],"baseline_policy":{"count_weight":.5,"thresholds":[.31]*3},"candidate_policy":{"count_weight":weight,"thresholds":policy},"sha256":v6["sha256"]}
    (ROOT/"v6-inference-bundle.json").write_text(json.dumps(bundle,separators=(",",":")))
    print(json.dumps(result))
if __name__=="__main__":main()
