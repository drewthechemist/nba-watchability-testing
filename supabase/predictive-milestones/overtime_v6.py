"""Research-only overtime extension, preserving frozen V6 regulation alerts.

Train a regularized remaining-points count model on overtime snapshots only.
Use regulation V6 unchanged. Select incremental policy on training games only.
No extra provider calls or production writes.
"""
import collections,json,itertools
import numpy as np
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from scipy.stats import poisson
from train_v4 import ROOT,load,extract
from confirmation_v6 import predict
from stage_policy_v4 import prepare,measure

def overtime_rows(games):
    X=[]; y=[]; keys=[]; times=[]; current=[]; actual={}; reached={}
    for g in games:
        gid=g["game_id"]
        finals={p["player_id"]:p for p in g["final"]["players"]}
        for pid,p in finals.items():
            if p["pts"]>=50:actual[(gid,pid)]=True
        history=collections.defaultdict(list);seen=set()
        for o in g["observations"]:
            t=(o["now"]-100)/60
            period=int(o["row"]["period"])
            for p in o["box"]["players"]:
                pid=p["player_id"];key=(gid,pid);pts=int(p["pts"])
                if pts>=50:reached.setdefault(key,t)
                played=p["seconds_played"]/60
                h=history[pid]
                h.append((t,pts,played))
                if period<5 or not 15<=pts<50:continue
                end=48+5*(period-4);rem=end-t
                if not 0<rem<=5 or (pid,int(t)) in seen:continue
                old=next((v for v in reversed(h) if v[0]<=t-3),None)
                if old is None or t-old[0]>6:continue
                seen.add((pid,int(t)))
                margin=abs(o["row"]["home_score"]-o["row"]["away_score"])
                recent=(pts-old[1])/(t-old[0])
                recent_play=(played-old[2])/(t-old[0])
                if not 0<=played<=t+1/60 or not 0<=recent_play<=1.01:
                    raise ValueError("invalid overtime exposure")
                x=[rem/5,min(margin,20)/10,pts/max(played,1),recent,
                   recent_play,float(p["on_court"]),p["fga"]/max(played,1),
                   p["ft_events"]/max(played,1),p["foul_events"]/6,
                   played/max(t,1),min(period-5,3),pts/50]
                left=int(finals[pid]["pts"])-pts
                if left<0:raise ValueError("negative remaining points")
                X.append(x);y.append(left);keys.append(key);times.append(t);current.append(pts)
    return np.asarray(X),np.asarray(y),keys,times,actual,reached,np.asarray(current)

def regulation_mask(data,bundle):
    p,q=predict(data,bundle)
    t=np.asarray(data[3])
    thresholds=bundle["candidate_policy"]["thresholds"]
    if thresholds!=[.7,.7,.25] or bundle["candidate_policy"]["count_weight"]!=.5:
        raise ValueError("unexpected frozen V6 policy")
    return (p+q)/2>=np.where(t<24,.7,np.where(t<36,.7,.25))

def combined(reg,mask,ot,op,cut):
    # All regulation alerts are kept; overtime can only add new pursuits.
    _,_,keys,times,actual,reached=reg
    _,_,ok,otimes,oa,oreached,_=ot
    if actual!=oa:raise ValueError("outcome mismatch")
    first={}
    for k,t,on in zip(keys,times,mask):
        if on:first.setdefault(k,t)
    base=set(first)
    for k,t,p in zip(ok,otimes,op):
        if p>=cut:first.setdefault(k,t)
    hits=set(first)&set(actual);new=set(first)-base
    crossing=dict(reached)
    for k,t in oreached.items():crossing[k]=min(t,crossing.get(k,t))
    lead=[crossing[k]-first[k] for k in hits if k in crossing and crossing[k]>=first[k]]
    return {"alerts":len(first),"true_alerts":len(hits),"false_alerts":len(first)-len(hits),
            "achieved":len(actual),"precision":len(hits)/max(len(first),1),
            "recall":len(hits)/len(actual),"lead_samples":len(lead),
            "mean_sampled_lead":float(np.mean(lead)) if lead else None,
            "incremental_hits":len(new&set(actual)),"incremental_false_alarms":len(new-set(actual))}

def main():
    g1,s1=load(2024);g2,s2=load(2025)
    b=json.loads((ROOT/"v6-inference-bundle.json").read_text())
    if b["sha256"]!={"2024":s1,"2025":s2}:raise ValueError("archive mismatch")
    prior={};a=extract(g1,prior);v=extract(g2,prior)
    ma,mv=regulation_mask(a,b),regulation_mask(v,b)
    oa,ov=overtime_rows(g1),overtime_rows(g2)
    if len(oa[1])<100 or len(ov[1])<100:raise ValueError("insufficient overtime coverage")
    base=combined(v,mv,ov,np.zeros(len(ov[1])),2)
    if (base["true_alerts"],base["false_alerts"])!=(17,12):raise ValueError("baseline mismatch")
    s=StandardScaler().fit(oa[0])
    model=PoissonRegressor(alpha=.1,max_iter=500,tol=1e-7).fit(s.transform(oa[0]),oa[1])
    if model.n_iter_>=500:raise ValueError("count fit did not converge")
    def probs(o):
        mu=np.maximum(model.predict(s.transform(o[0])),.001)
        return poisson.sf(49-o[6],mu)
    pa,pv=probs(oa),probs(ov)
    # Include no-extension option; do not force a new alert.
    candidates=[]
    for cut in (.15,.25,.35,.45,.55,.65,.75,.85,1.01):
        r=combined(a,ma,oa,pa,cut)
        if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:
            candidates.append((cut,r))
    if not candidates:raise ValueError("no eligible policy")
    cut,r=max(candidates,key=lambda x:(x[1]["precision"],x[1]["recall"],x[1]["mean_sampled_lead"]))
    report={"baseline":base,"training":r,"validation":combined(v,mv,ov,pv,cut),
            "threshold":cut,"training_overtime_rows":len(oa[1]),"validation_overtime_rows":len(ov[1]),
            "training_overtime_player_games":len(set(oa[2])),"validation_overtime_player_games":len(set(ov[2])),
            "model":{"coef":model.coef_.tolist(),"intercept":float(model.intercept_),"mean":s.mean_.tolist(),"scale":s.scale_.tolist()},
            "limitations":["Overtime-only count model; Poisson tails may be miscalibrated.","Final target includes later overtime periods, which cannot be known at prediction time.","Threshold selected in-sample; reused development season; not independent validation.","No production deployment."],"sha256":b["sha256"]}
    (ROOT/"v6-overtime-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=="__main__":main()
