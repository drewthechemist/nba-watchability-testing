"""Audit frozen V6 false alarms and missed pursuits, without tuning on evaluation labels."""
import json
import numpy as np
from train_v4 import ROOT,load,extract
from confirmation_v6 import predict,confirm
def audit(games,data,bundle):
    p,q=predict(data,bundle)
    policy=bundle["candidate_policy"]["thresholds"]
    t=np.asarray(data[3]);mix=(p+q)/2
    cut=np.where(t<24,policy[0],np.where(t<36,policy[1],policy[2]))
    final={(g["game_id"],v["player_id"]):(g["date"],v) for g in games for v in g["final"]["players"]}
    first={};peak={}
    for i,k in enumerate(data[2]):
        if k not in peak or mix[i]>mix[peak[k]]:peak[k]=i
        if mix[i]>=cut[i]:first.setdefault(k,i)
    def row(k,i):
        date,v=final[k];x=data[0][i]
        return {"game_id":k[0],"player_id":k[1],"date":date,"name":v.get("name",v.get("player_name","")),"final_points":v["pts"],"final_minutes":v["seconds_played"]/60,"elapsed":float(t[i]),"points":float(x[0]*50),"margin":float(x[7]*20*48/t[i]),"minutes_played":float(x[17]*48),"on_court":bool(x[18]),"prior_minutes":float(x[23]*48),"recent_scoring":float(x[4]),"count_probability":float(p[i]),"logistic_probability":float(q[i]),"probability":float(mix[i]),"peak_probability":float(mix[peak[k]])}
    false=[row(k,i) for k,i in first.items() if k not in data[4]]
    hits=[row(k,i) for k,i in first.items() if k in data[4]]
    missed=[row(k,peak[k]) if k in peak else {"game_id":k[0],"player_id":k[1],"reason":"no eligible observations"} for k in data[4] if k not in first]
    return {"false_alarms":false,"hits":hits,"missed":missed,"metrics":confirm(data,p,q,policy,0,1)}
def main():
    a,sa=load(2024);b,sb=load(2025)
    bundle=json.loads((ROOT/"v6-inference-bundle.json").read_text())
    if bundle["sha256"]!={"2024":sa,"2025":sb}:raise ValueError("archive mismatch")
    prior={};train=extract(a,prior);valid=extract(b,prior)
    result={"training":audit(a,train,bundle),"development":audit(b,valid,bundle),"limitations":["Diagnostic use only; evaluation errors must not be used to select new thresholds and then represented as independent validation."]}
    if len(result["development"]["false_alarms"])!=12 or len(result["development"]["hits"])!=17:raise ValueError("baseline mismatch")
    (ROOT/"v6-error-audit.json").write_text(json.dumps(result,indent=2))
    print(json.dumps(result))
if __name__=="__main__":main()
