"""Frozen V4 error audit and train-only projected exposure experiments."""
import json, math, collections
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import brier_score_loss,log_loss
from train_v4 import ROOT,load,extract,evaluate

def errors(games,data,p,threshold):
    _,_,keys,times,actual,reached=data
    first={};peak={}
    for i,(k,t,v) in enumerate(zip(keys,times,p)):
        if k not in peak or v>p[peak[k]]:peak[k]=i
        if v>=threshold:first.setdefault(k,i)
    final={(g["game_id"],q["player_id"]):(g["date"],q) for g in games for q in g["final"]["players"]}
    result=[]
    for k in sorted((set(first)-set(actual))|(set(actual)-set(first))):
        i=first.get(k,peak.get(k))
        date,q=final[k]
        row=data[0][i] if i is not None else None
        result.append(dict(game_id=k[0],player_id=k[1],name=q["name"],date=date,final_points=q["pts"],final_minutes=q["seconds_played"]/60,
            kind="false_alarm" if k in first else "missed",probability=float(p[i]) if i is not None else None,elapsed=times[i] if i is not None else None,
            points_at_alert=round(float(row[0]*50)) if row is not None else None,minutes_at_alert=float(row[17]*48) if row is not None else None,
            on_court=bool(row[18]) if row is not None else None,peak_probability=float(p[peak[k]]) if k in peak else None))
    return result

def project(x):
    rem=x[:,1]*24;elapsed=48-rem;played=x[:,17]*48
    prior=x[:,23]*48;recent=x[:,24];margin=x[:,7]*20*48/np.maximum(elapsed,1)
    # Fixed heuristic opportunity features, no final minutes or outcomes.
    participation=np.clip(.45*played/np.maximum(elapsed,1)+.35*prior/48+.20*recent,0,1)
    projected=rem*participation
    blowout=np.clip((margin-12)/25,0,1)*elapsed/48
    foul=np.clip((x[:,22]-3)/3,0,1)*rem/48
    adjusted=projected*(1-.5*blowout)*(1-.4*foul)
    gap=50-x[:,0]*50
    return np.column_stack([x,projected/24,adjusted/24,gap/np.maximum(adjusted,1),x[:,19]*adjusted/50,participation,blowout,foul])

def main():
    a_games,sha1=load(2024);b_games,sha2=load(2025)
    prior={};a=extract(a_games,prior);b=extract(b_games,prior)
    frozen=json.loads((ROOT/"v4-training-report.json").read_text())
    if frozen["sha256"]!={"2024":sha1,"2025":sha2}:raise ValueError("archive fingerprint mismatch")
    old=frozen["models"]["v4_exposure"]
    z=((b[0]-old["mean"])/old["scale"])@old["coefficients"]+old["intercept"]
    p=1/(1+np.exp(-np.clip(z,-700,700)))
    baseline=evaluate(b,p,old["training_selected"]["threshold"])
    if baseline!=old["validation"]:
        for key in baseline:
            if isinstance(baseline[key],float):
                if not math.isclose(baseline[key],old["validation"][key],rel_tol=1e-10):raise ValueError("frozen metric mismatch")
            elif baseline[key]!=old["validation"][key]:raise ValueError("frozen metric mismatch")
    report={"baseline":baseline,"errors":errors(b_games,b,p,old["training_selected"]["threshold"]),"experiments":{},"sha256":frozen["sha256"],"note":"2024-25 reused development season. All choices fixed or selected on training only. Projections are heuristics."}
    x1,x2=project(a[0]),project(b[0])
    for c in (.01,.1,1.0):
        s=StandardScaler().fit(x1);m=LogisticRegression(C=c,max_iter=1500,tol=1e-8).fit(s.transform(x1),a[1])
        if max(m.n_iter_)>=1500:raise ValueError("nonconvergence")
        pa=m.predict_proba(s.transform(x1))[:,1];pb=m.predict_proba(s.transform(x2))[:,1]
        grid=[evaluate(a,pa,float(t)) for t in np.arange(.01,.951,.01)]
        eligible=[r for r in grid if r["recall"]>=.9 and (r["mean_sampled_lead"] or 0)>=5]
        if not eligible:continue
        chosen=max(eligible,key=lambda r:(r["precision"],r["recall"],r["mean_sampled_lead"]))
        report["experiments"][str(c)]={"training":chosen,"validation":evaluate(b,pb,chosen["threshold"]),"brier":float(brier_score_loss(b[1],pb)),"logloss":float(log_loss(b[1],pb)),"coef":m.coef_[0].tolist(),"intercept":float(m.intercept_[0]),"mean":s.mean_.tolist(),"scale":s.scale_.tolist()}
    (ROOT/"v4-refinement-report.json").write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k!="errors"}))
if __name__=="__main__":main()
