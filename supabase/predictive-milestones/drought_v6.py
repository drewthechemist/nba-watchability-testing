"""Targeted late-game drought sensitivity; preserve frozen V6 and OT.
Research only. The development error audit motivated the hypothesis;
therefore development results are diagnostic, not independent validation.
"""
import json,itertools
import numpy as np
from scipy.stats import poisson
from train_v4 import ROOT,load,extract
from confirmation_v6 import predict
from overtime_v6 import overtime_rows,combined,regulation_mask

def ot_probs(o,m):
    mu=np.maximum(np.exp(np.clip(((o[0]-m["mean"])/m["scale"])@m["coef"]+m["intercept"],-700,700)),.001)
    return poisson.sf(49-o[6],mu)

def regulation(data,p,q,penalty,window,rate):
    x=data[0];t=np.asarray(data[3]);mix=(p+q)/2
    # Short scoring drought proxy: causal recent game-clock scoring rate.
    # Limit penalty to players who actually played during the recent window.
    drought=(x[:,4]<=rate)&(x[:,24]>=.5)&(t>=36)&(t<48-window)
    cut=np.where(t<36,.7,.25)+penalty*drought
    return mix>=cut

def main():
    a,sa=load(2024);b,sb=load(2025)
    bundle=json.loads((ROOT/"v6-inference-bundle.json").read_text())
    ot=json.loads((ROOT/"v6-overtime-report.json").read_text())
    if bundle["sha256"]!=ot["sha256"] or ot["sha256"]!={"2024":sa,"2025":sb}:raise ValueError("archive mismatch")
    prior={};tr=extract(a,prior);va=extract(b,prior)
    oa,ob=overtime_rows(a),overtime_rows(b)
    pa,qa=predict(tr,bundle);pb,qb=predict(va,bundle)
    ta,tb=ot_probs(oa,ot["model"]),ot_probs(ob,ot["model"])
    base=combined(va,regulation_mask(va,bundle),ob,tb,ot["threshold"])
    if (base["true_alerts"],base["false_alerts"])!=(18,12):raise ValueError("frozen combined baseline mismatch")
    candidates=[]
    for penalty,window,rate in itertools.product((0,.05,.10,.15), (0,2), (0,.25)):
        r=combined(tr,regulation(tr,pa,qa,penalty,window,rate),oa,ta,ot["threshold"])
        if r["recall"]>=.90 and (r["mean_sampled_lead"] or 0)>=5:
            candidates.append((penalty,window,rate,r))
    if not candidates:raise ValueError("no eligible policy")
    penalty,window,rate,r=max(candidates,key=lambda v:(v[3]["precision"],v[3]["recall"],v[3]["mean_sampled_lead"],-v[0]))
    result={"tested":16,"eligible":len(candidates),"baseline":base,"selected":{"threshold_penalty":penalty,"exempt_final_minutes":window,"recent_rate_max":rate},"training":r,"development":combined(va,regulation(va,pb,qb,penalty,window,rate),ob,tb,ot["threshold"]),"limitations":["Hypothesis informed by reused development error audit; not independent validation.","Only 20 positive training games.","Scoring drought is a game-clock proxy, not a possession-level measure.","No production deployment."],"sha256":bundle["sha256"]}
    (ROOT/"v6-drought-report.json").write_text(json.dumps(result,indent=2));print(json.dumps(result))
if __name__=="__main__":main()
