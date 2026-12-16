"""Research-only V4 fit. Frozen training season, same-row feature ablation.
2024-25 is a reused development season, not an untouched holdout.
"""
import collections, itertools, json, math, pathlib, hashlib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss
from sklearn.preprocessing import StandardScaler

ROOT=pathlib.Path("historical-output")
def load(season):
    path=ROOT/f"enriched-{season}.ndjson"
    games=[json.loads(line) for line in path.open()]
    if len(games)<1169 or len({g["game_id"] for g in games})!=len(games): raise ValueError("invalid replay coverage")
    return sorted(games,key=lambda g:(g["date"],g["game_id"])),hashlib.sha256(path.read_bytes()).hexdigest()

def extract(games,prior):
    X=[]; y=[]; keys=[]; times=[]; actual={}; reached={}
    for day,batch in itertools.groupby(games,key=lambda g:g["date"]):
        batch=list(batch)
        for g in batch:
            gid=g["game_id"]; finals={p["player_id"]:p for p in g["final"]["players"]}
            for pid,p in finals.items():
                if p["pts"]>=50:actual[(gid,pid)]=True
            history=collections.defaultdict(list); seen=set()
            for o in g["observations"]:
                t=(o["now"]-100)/60
                if not 0<=t<=53+15:raise ValueError("invalid clock")
                for p in o["box"]["players"]:
                    pid=p["player_id"];key=(gid,pid);pts=p["pts"]
                    if pts>=50:reached.setdefault(key,t)
                    h=history[pid];h.append((t,pts,p["seconds_played"]/60))
                    if o["row"]["period"]>4 or t<12 or t>=48 or not 15<=pts<50 or (pid,int(t)) in seen:continue
                    old=next((v for v in reversed(h) if v[0]<=t-3),None)
                    if old is None or t-old[0]>6:continue
                    seen.add((pid,int(t)))
                    n,s,ss,n40,n50,mins=prior.get(pid,(0,0,0,0,0,0))
                    mean=(s+120)/(n+10);std=math.sqrt(max(0,(ss+2080)/(n+10)-mean**2))
                    rem=48-t; margin=abs(o["row"]["home_score"]-o["row"]["away_score"])
                    pace=pts/t; recent=(pts-old[1])/(t-old[0]); need=(50-pts)/max(rem,1)
                    played=p["seconds_played"]/60; prior_min=(mins+240)/(n+10)
                    recent_play=played-old[2]
                    if not 0<=played<=t+1/60 or recent_play<0:raise ValueError("invalid exposure")
                    base=[pts/50,rem/24,min(margin,40)/20,pace,recent,mean/25,need/3,margin/20*t/48,std/15,(n40+.1)/(n+10),(n50+.01)/(n+10),math.log1p(n),need**2,pace*rem/48,recent-pace,mean*rem/1200,mean*need/25]
                    extra=[played/48,float(p["on_court"]),pts/max(played,1),p["fga"]/max(played,1),p["ft_events"]/max(played,1),p["foul_events"],prior_min/48,recent_play/(t-old[0]),(pts-old[1])/max(recent_play,1),max(0,prior_min-played),margin*t/960,need/max(prior_min/48,.1)]
                    X.append(base+extra);y.append(int(finals[pid]["pts"]>=50));keys.append(key);times.append(t)
        # Entire date excluded from every game on that date.
        for g in batch:
            for p in g["final"]["players"]:
                pid=p["player_id"];pts=p["pts"];n,s,ss,a,b,m=prior.get(pid,(0,0,0,0,0,0))
                prior[pid]=(n+1,s+pts,ss+pts*pts,a+int(pts>=40),b+int(pts>=50),m+p["seconds_played"]/60)
    return np.asarray(X),np.asarray(y),keys,times,actual,reached

def evaluate(data,probs,threshold):
    _,_,keys,times,actual,reached=data
    alerts={}
    for k,t,p in zip(keys,times,probs):
        if p>=threshold:alerts.setdefault(k,t)
    hits=set(alerts)&set(actual)
    lead=[reached[k]-alerts[k] for k in hits if k in reached and reached[k]>=alerts[k]]
    return dict(threshold=threshold,alerts=len(alerts),true_alerts=len(hits),false_alerts=len(alerts)-len(hits),achieved=len(actual),precision=len(hits)/len(alerts) if alerts else 0,recall=len(hits)/len(actual),lead_samples=len(lead),mean_sampled_lead=float(np.mean(lead)) if lead else None)

def main():
    train,sha1=load(2024);valid,sha2=load(2025)
    prior={};a=extract(train,prior);b=extract(valid,prior)
    report={"train_games":len(train),"validation_games":len(valid),"train_rows":len(a[1]),"validation_rows":len(b[1]),"train_events":len(a[4]),"validation_events":len(b[4]),"sha256":{"2024":sha1,"2025":sha2},"limitations":["Reused development validation season","Regulation prediction samples; final outcome includes overtime","Reconstructed exposure; free throw and foul events are proxies","Same-row scoring-only ablation uses new history features, not frozen V3-C"],"models":{}}
    for name,d in [("scoring_only_ablation",17),("v4_exposure",29)]:
        scaler=StandardScaler().fit(a[0][:,:d]); model=LogisticRegression(C=.1,max_iter=1500,solver="lbfgs",tol=1e-8).fit(scaler.transform(a[0][:,:d]),a[1])
        if max(model.n_iter_)>=1500:raise ValueError("fit did not converge")
        pa=model.predict_proba(scaler.transform(a[0][:,:d]))[:,1];pb=model.predict_proba(scaler.transform(b[0][:,:d]))[:,1]
        grid=[evaluate(a,pa,float(t)) for t in np.arange(.01,.951,.01)]
        eligible=[r for r in grid if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5]
        if not eligible:raise ValueError("no eligible threshold")
        chosen=max(eligible,key=lambda r:(r["precision"],r["recall"],r["mean_sampled_lead"]))
        report["models"][name]={"training_selected":chosen,"validation":evaluate(b,pb,chosen["threshold"]),"validation_brier":float(brier_score_loss(b[1],pb)),"validation_logloss":float(log_loss(b[1],pb)),"iterations":int(model.n_iter_[0]),"coefficients":model.coef_[0].tolist(),"intercept":float(model.intercept_[0]),"scale":scaler.scale_.tolist(),"mean":scaler.mean_.tolist()}
    (ROOT/"v4-training-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
if __name__=="__main__":main()
