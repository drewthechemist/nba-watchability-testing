"""Research-only nonlinear challenger with deliberately shallow trees.
Fit and select alert thresholds on 2023-24 only. 2024-25 is reused development data.
Compare on exactly the same observations and player-game outcomes as V4-B.
"""
import json
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import brier_score_loss,log_loss
from train_v4 import ROOT,load,extract
from refine_v4 import project
from stage_policy_v4 import prepare,measure,scores

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    frozen=json.loads((ROOT/"v4-refinement-report.json").read_text())
    if frozen["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive fingerprint mismatch")
    prior={};a=extract(g1,prior);b=extract(g2,prior)
    m=frozen["experiments"]["0.1"]
    pa,pb=scores(a[0],m),scores(b[0],m)
    fixed=(m["training"]["threshold"],)*3
    baseline=measure(prepare(b,pb),fixed)
    if baseline["true_alerts"]!=17 or baseline["false_alerts"]!=25:raise ValueError("baseline mismatch")
    x1,x2=project(a[0]),project(b[0])
    if not np.isfinite(x1).all() or not np.isfinite(x2).all():raise ValueError("nonfinite inputs")
    results={}
    # Fixed, small model family; no validation-driven parameter selection.
    for depth in (2,3):
        model=HistGradientBoostingClassifier(max_depth=depth,max_leaf_nodes=2**depth,
            learning_rate=.05,max_iter=150,min_samples_leaf=100,l2_regularization=10,
            early_stopping=False,random_state=42).fit(x1,a[1])
        ta=model.predict_proba(x1)[:,1];tb=model.predict_proba(x2)[:,1]
        for name,qa,qb in [(f"tree-{depth}",ta,tb),(f"ensemble-{depth}",(ta+pa)/2,(tb+pb)/2)]:
            p1,p2=prepare(a,qa),prepare(b,qb)
            candidates=[]
            for t in np.arange(.01,.951,.01):
                policy=(float(t),)*3
                r=measure(p1,policy)
                if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:candidates.append((policy,r))
            if not candidates:
                results[name]={"status":"no feasible training threshold"};continue
            policy,r=max(candidates,key=lambda v:(v[1]["precision"],v[1]["recall"],v[1]["mean_sampled_lead"]))
            results[name]={"threshold":policy[0],"training":r,"validation":measure(p2,policy),
                "brier":float(brier_score_loss(b[1],qb)),"logloss":float(log_loss(b[1],qb))}
    feasible=[(name,r) for name,r in results.items() if "training" in r]
    selected=max(feasible,key=lambda v:(v[1]["training"]["precision"],v[1]["training"]["recall"],v[1]["training"]["mean_sampled_lead"]))[0] if feasible else None
    report={"baseline":baseline,"experiments":results,"training_selected":selected,
        "limitations":["Only 20 training milestone games; trees may overfit repeated snapshots.",
        "Training-set threshold and architecture selection can be optimistic.",
        "2024-25 reused development data, not independent holdout.",
        "No model deployment or live inference."],"sha256":frozen["sha256"]}
    (ROOT/"v5-nonlinear-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=="__main__":main()
