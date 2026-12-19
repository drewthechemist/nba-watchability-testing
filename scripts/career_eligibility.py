"""Produce per-player historical verification eligibility; never assert career completeness."""
import json,pathlib,collections
import pyarrow.parquet as pq
def build():
    profiles=json.loads(pathlib.Path("career-profile-research.json").read_text())["profiles"]
    identities=json.loads(pathlib.Path("career-identity-research.json").read_text())["mapping"]
    reports=json.loads(pathlib.Path("career-reconciliation.json").read_text())
    output={};reasons=collections.Counter()
    for pid,p in profiles.items():
        nba=identities[pid]["nba_id"];first=p["first_observed_season"]
        failed=[];verified=[]
        for r in reports:
            y=r["year"]
            if y<first:continue
            if nba in r["mismatched_players"]:failed.append({"year":y,"reason":"individual_totals_mismatch"})
            elif r["team_score_mismatches"]>0 and nba in r["verified_players"]:failed.append({"year":y,"reason":"season_team_score_discrepancy"})
            elif nba in r["verified_players"]:verified.append(y)
        if failed:reasons["historical_discrepancy"]+=1
        else:reasons["historical_totals_reconciled"]+=1
        output[pid]={"nba_id":nba,"first_observed_season":first,"verified_historical_seasons":verified,"exceptions":failed,"historical_totals_reconciled":not failed,"career_complete":False}
    summary={"players":len(output),"historical_totals_reconciled":reasons["historical_totals_reconciled"],"historical_discrepancy":reasons["historical_discrepancy"],"certified_careers":0,"remaining_gates":["verified debut","independent current-season appearance coverage","usage rights"]}
    pathlib.Path("career-eligibility.json").write_text(json.dumps({"summary":summary,"players":output}))
    print(json.dumps(summary))
if __name__=="__main__":build()
