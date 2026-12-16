"""Remaining-points distribution challenger. Train on all eligible scoring snapshots.
Fit count mean and empirical predictive residual distribution using chronological
out-of-fold predictions on the training season. No validation-season tuning.
"""
import json
import numpy as np
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import brier_score_loss,log_loss,mean_absolute_error
from train_v4 import ROOT,load,extract
from refine_v4 import project
from stage_policy_v4 import prepare,measure,scores

# Drop target-specific transforms: gap/remaining, squared gap, historical mean*gap,
# required scoring rates and their projected exposure variants.
KEEP=[0,1,2,3,4,5,7,8,9,10,11,13,14,15,17,18,19,20,21,22,23,24,25,26,27,29,30,32,33,34,35]
def labels(games,data):
    final={(g["game_id"],p["player_id"]):p["pts"] for g in games for p in g["final"]["players"]}
    dates={g["game_id"]:g["date"] for g in games}
    current=np.rint(data[0][:,0]*50).astype(int)
    target=np.array([final[k] for k in data[2]])-current
    if np.any(target<0) or not np.array_equal(target>=50-current,data[1].astype(bool)):
        raise ValueError("remaining-point target mismatch")
    return target,current,np.array([dates[k[0]] for k in data[2]])

def fit(x,y):
    s=StandardScaler().fit(x)
    m=PoissonRegressor(alpha=.02,max_iter=500,tol=1e-7).fit(s.transform(x),y)
    if m.n_iter_>=500:raise ValueError("count fit did not converge")
    return s,m
def mean_predict(s,m,x):
    return np.maximum(m.predict(s.transform(x)),.001)
def fit_residuals(mu,y,elapsed):
    # Standardize residuals by sqrt(mean+1). Pool by game stage,
    # estimate the distribution only from earlier-trained OOF forecasts.
    r=(y-mu)/np.sqrt(mu+1)
    groups=[np.sort(r[(elapsed>=lo)&(elapsed<hi)]) for lo,hi in [(12,24),(24,36),(36,48)]]
    if min(map(len,groups))<100:raise ValueError("insufficient residual calibration")
    return groups
def tail(mu,current,elapsed,groups,target=50):
    z=(target-current-.5-mu)/np.sqrt(mu+1)
    p=np.zeros(len(mu))
    for (lo,hi),r in zip([(12,24),(24,36),(36,48)],groups):
        mask=(elapsed>=lo)&(elapsed<hi)
        p[mask]=(len(r)-np.searchsorted(r,z[mask],side="left")+.5)/(len(r)+1)
    return p

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    frozen=json.loads((ROOT/"v4-refinement-report.json").read_text())
    if frozen["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive fingerprint mismatch")
    prior={};a=extract(g1,prior);b=extract(g2,prior)
    x1,x2=project(a[0])[:,KEEP],project(b[0])[:,KEEP]
    y1,c1,d1=labels(g1,a);y2,c2,d2=labels(g2,b)
    t1=np.asarray(a[3]);t2=np.asarray(b[3])
    dates=np.unique(d1)
    # First half-season warmup; expanding-window validation over the second half.
    folds=np.array_split(dates[len(dates)//2:],3)
    oof=np.full(len(y1),np.nan)
    for fold in folds:
        tr=d1<fold[0];va=np.isin(d1,fold)
        s,m=fit(x1[tr],y1[tr]);oof[va]=mean_predict(s,m,x1[va])
    valid=np.isfinite(oof)
    # Split OOF calibration and policy selection chronologically; no overlap.
    cal=valid&(d1<folds[-1][0]);sel=valid&(d1>=folds[-1][0])
    groups=fit_residuals(oof[cal],y1[cal],t1[cal])
    s,m=fit(x1,y1)
    mu1,mu2=mean_predict(s,m,x1),mean_predict(s,m,x2)
    p1,p2=tail(mu1,c1,t1,groups),tail(mu2,c2,t2,groups)
    p_oof=tail(oof[sel],c1[sel],t1[sel],groups)
    # Policy selection uses full training predictions, explicitly optimistic;
    # OOF metrics independently expose that optimism. No validation labels used.
    v4=frozen["experiments"]["0.1"]
    baseline=measure(prepare(b,scores(b[0],v4)),(v4["training"]["threshold"],)*3)
    if baseline["true_alerts"]!=17 or baseline["false_alerts"]!=25:raise ValueError("baseline mismatch")
    results={}
    for name,pa,pb in [("count_tail",p1,p2),("equal_ensemble",(p1+scores(a[0],v4))/2,(p2+scores(b[0],v4))/2)]:
        aa,bb=prepare(a,pa),prepare(b,pb)
        candidates=[]
        for t in np.arange(.01,.951,.01):
            r=measure(aa,(float(t),)*3)
            if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:candidates.append((float(t),r))
        if not candidates:results[name]={"status":"no feasible threshold"};continue
        cut,r=max(candidates,key=lambda v:(v[1]["precision"],v[1]["recall"],v[1]["mean_sampled_lead"]))
        results[name]={"threshold":cut,"training":r,"validation":measure(bb,(cut,)*3),"brier":float(brier_score_loss(b[1],pb)),"logloss":float(log_loss(b[1],pb))}
    report={"baseline":baseline,"experiments":results,"train_rows":len(y1),"validation_rows":len(y2),
        "training_final_30_rows":int(np.sum(y1+c1>=30)),"training_final_40_rows":int(np.sum(y1+c1>=40)),
        "calibration_rows":int(cal.sum()),"oof_evaluation_rows":int(sel.sum()),
        "oof_brier":float(brier_score_loss(a[1][sel],p_oof)),"remaining_points_mae":float(mean_absolute_error(y2,mu2)),
        "calibration_group_sizes":[len(r) for r in groups],"model":{"features":KEEP,"coef":m.coef_.tolist(),"intercept":float(m.intercept_),"mean":s.mean_.tolist(),"scale":s.scale_.tolist()},
        "limitations":["Eligible snapshots start at 15 points; not all NBA appearances.","Empirical standardized residuals approximate a discrete count distribution and may underestimate extreme tails.","Threshold chosen on in-sample training predictions; OOF calibration uses earlier games only.","2024-25 reused development season; not independent holdout.","Final scoring includes overtime; predictions regulation-only."],"sha256":frozen["sha256"]}
    (ROOT/"v6-count-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=="__main__":main()
