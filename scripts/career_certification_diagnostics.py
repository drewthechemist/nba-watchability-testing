"""Research certification diagnostics: compare full dated appearances up to the exact shared cutoff."""
import collections,json,pathlib
from match_career_identities import load
from reconcile_career_totals import acquire
import pyarrow.parquet as pq
def build():
    ids=json.loads(pathlib.Path("career-identity-research.json").read_text())["mapping"]
    eligible=json.loads(pathlib.Path("career-eligibility.json").read_text())["players"]
    debut=json.loads(pathlib.Path("career-debut-evidence.json").read_text())["players"]
    cache=json.loads(pathlib.Path(".nba-player-cache/2026.json").read_text())
    b,n,_=load(".nba-player-cache/2026.json","career-input/2027.parquet")
    # Earlier release may lag the BDL cache. Require every date, not just intersection.
    latest=max(s[0] for rows in n.values() for s in rows)
    through=cache["through"];counts=collections.Counter();out={}
    for pid,v in ids.items():
        bid=int(pid);nid=v["nba_id"];bs=b.get(bid,set());ns=n.get(nid,set())
        shared_b={s for s in bs if s[0]<=latest}
        same=bool(shared_b) and shared_b==ns
        full=same and latest==through and bs==ns
        historical=eligible[pid]["historical_totals_reconciled"]
        status=debut[pid]["status"]
        if same:counts["shared_cutoff_exact"]+=1
        if full:counts["full_cutoff_exact"]+=1
        if historical and same:counts["historical_and_shared_exact"]+=1
        out[pid]={"nba_id":nid,"historical_reconciled":historical,"draft_evidence":status,"shared_cutoff_exact":same,"full_cutoff_exact":full,"bdl_appearances":len(bs),"nba_appearances":len(ns),"unmatched_bdl":len(bs-ns),"unmatched_nba":len(ns-bs),"career_complete":False,"usage_approved":False}
    report={"players":len(out),"bdl_through":through,"nba_latest":latest,**counts,"certified_careers":0}
    pathlib.Path("career-certification-diagnostics.json").write_text(json.dumps({"report":report,"players":out}))
    print(json.dumps(report))
if __name__=="__main__":build()
