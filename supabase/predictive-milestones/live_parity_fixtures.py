"""Generate independent numerical parity fixtures from frozen sklearn/scipy fit."""
import json
import numpy as np
from scipy.special import expit
from scipy.stats import poisson
from train_v4 import ROOT,load,extract
from live_compatible import features
def main():
    a,sa=load(2024);b,sb=load(2025)
    report=json.loads((ROOT/"live-compatible-report.json").read_text())
    if report["sha256"]!={"2024":sa,"2025":sb}:raise ValueError("archive mismatch")
    prior={};extract(a,prior);data=extract(b,prior)
    x=features(data);m=report["model"]
    z=(x-m["mean"])/m["scale"]
    pts=np.rint(x[:,0]*50).astype(int);t=np.asarray(data[3])
    margin=np.rint(x[:,5]*960/t).astype(int)
    p=(expit(z@m["logistic_coef"]+m["logistic_intercept"])+poisson.sf(49-pts,np.exp(z@m["count_coef"]+m["count_intercept"])))/2
    cut=np.where(t<36,.7,.3)
    # This fixture tests numerical inference, not live availability of history.
    rows=[{"input":{"points":int(pts[i]),"elapsed":float(t[i]),"margin":int(margin[i]),"priorElapsed":float(t[i]-4)},"probability":float(p[i]),"threshold":float(cut[i]),"alert":bool(p[i]>=cut[i])} for i in range(len(t))]
    (ROOT/"live-parity-fixtures.json").write_text(json.dumps(rows,separators=(",",":")))
    print("parity fixture count:",len(rows))
if __name__=="__main__":main()
