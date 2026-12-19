"""Use independent draft history as a lower bound on possible NBA debut; never infer debut from draft alone."""
import collections,json,pathlib
from reconcile_career_totals import acquire
import pyarrow.parquet as pq
def build():
    ids=json.loads(pathlib.Path("career-identity-research.json").read_text())["mapping"]
    eligible=json.loads(pathlib.Path("career-eligibility.json").read_text())["players"]
    wanted={x["nba_id"] for x in ids.values()};draft=collections.defaultdict(set);fingerprints={}
    for year in range(1997,2028):
        path,sha=acquire("nba_stats_draft","draft",year);fingerprints[year]=sha
        for r in pq.read_table(path,columns=["person_id","season"]).to_pylist():
            if r["person_id"] in wanted and isinstance(r["season"],int):draft[r["person_id"]].add((year,r["season"]))
    out={};counts=collections.Counter()
    for pid,p in eligible.items():
        years=draft[p["nba_id"]];first=p["first_observed_season"]
        pair=next(iter(years)) if len(years)==1 else None
        year=pair[1] if pair else None
        status="draft_not_verified"
        if year is not None:
            if year<2003:status="draft_predates_archive"
            elif year==first:status="draft_end_year_alignment_candidate"
            elif year+1>first:status="inconsistent_draft"
            elif year+1==first:status="draft_and_first_season_agree"
            else:status="draft_before_first_appearance"
        counts[status]+=1
        if status=="draft_and_first_season_agree" and p["historical_totals_reconciled"]:counts["reconciled_draft_aligned"]+=1
        out[pid]={"nba_id":p["nba_id"],"draft_year":year,"draft_asset_year":pair[0] if pair else None,"first_observed_season":first,"status":status,"career_complete":False}
    report={"players":len(out),**counts,"certified_careers":0,"note":"Draft release filenames are not assumed to be draft years; use row season, and treat draft as corroboration only."}
    pathlib.Path("career-debut-evidence.json").write_text(json.dumps({"report":report,"players":out,"source_sha256":fingerprints}))
    print(json.dumps(report));print(json.dumps({"draft_year_offset_distribution":dict(collections.Counter(str(x["first_observed_season"]-x["draft_year"]) for x in out.values() if x["draft_year"] is not None)),"draft_asset_field_offsets":dict(collections.Counter(str(x["draft_asset_year"]-x["draft_year"]) for x in out.values() if x["draft_year"] is not None))}))
if __name__=="__main__":build()
