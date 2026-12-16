"""Live-compatible scoring-only challenger: no lineup, minutes, FTA or foul proxies.
Historical player priors intentionally excluded until a live prior store is verified.
Use only current score, regulation clock, and player points.
"""
import json
import numpy as np
from sklearn.linear_model import LogisticRegression,PoissonRegressor
from sklearn.preprocessing import StandardScaler
from scipy.stats import poisson
from train_v4 import ROOT,load,extract
from remaining_points_v6 import labels
from stage_policy_v4 import prepare,measure
def features(data):
    x=data[0];t=np.asarray(data[3]);pts=x[:,0]*50;rem=48-t
    margin=x[:,7]*960/np.maximum(t,1)
    return np.column_stack([pts/50,rem/24,np.minimum(margin,40)/20,pts/t,(50-pts)/np.maximum(rem,1),margin*t/960])
def main():
    g1,s1=load(2024);g2,s2=load(2025)
    prior={};a=extract(g1,prior);b=extract(g2,prior)
    x1,x2=features(a),features(b)
    y1,c1,_=labels(g1,a);_,c2,_=labels(g2,b)
    s=StandardScaler().fit(x1);z1,z2=s.transform(x1),s.transform(x2)
    logistic=LogisticRegression(C=.1,max_iter=1500).fit(z1,a[1])
    count=PoissonRegressor(alpha=.02,max_iter=500).fit(z1,y1)
    pa,pb=logistic.predict_proba(z1)[:,1],logistic.predict_proba(z2)[:,1]
    qa,qb=poisson.sf(49-c1,count.predict(z1)),poisson.sf(49-c2,count.predict(z2))
    results={}
    for name,p,q in [("logistic",pa,pb),("count",qa,qb),("ensemble",(pa+qa)/2,(pb+qb)/2)]:
        aa,bb=prepare(a,p),prepare(b,q)
        candidates=[]
        for early in (.3,.5,.7):
            for late in (.10,.15,.20,.25,.30):
                policy=(early,early,late)
                r=measure(aa,policy)
                if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:candidates.append((policy,r))
        if candidates:
            policy,r=max(candidates,key=lambda v:(v[1]["precision"],v[1]["recall"],v[1]["mean_sampled_lead"]))
            results[name]={"policy":policy,"training":r,"development":measure(bb,policy)}
        else:results[name]={"status":"no feasible training policy"}
    report={"experiments":results,"features":["points/50","remaining/24","capped_margin/20","points/elapsed","required_rate","margin*elapsed/960"],"model":{"mean":s.mean_.tolist(),"scale":s.scale_.tolist(),"logistic_coef":logistic.coef_[0].tolist(),"logistic_intercept":float(logistic.intercept_[0]),"count_coef":count.coef_.tolist(),"count_intercept":float(count.intercept_)},"sha256":{"2024":s1,"2025":s2},"limitations":["Uses existing V4 eligibility samples, including prior observation requirement; live sampling parity still required.","No overtime extension.","In-sample policy selection; reused development season.","Not V6 and not deployed."]}
    (ROOT/"live-compatible-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=="__main__":main()
