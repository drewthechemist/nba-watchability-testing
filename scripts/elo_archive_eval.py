"""Extract audited final scores from existing public season archives."""
import collections,json,pathlib
import pyarrow.parquet as pq
from elo_v2 import evaluate
def load(season):
    path=pathlib.Path(f"historical-input/pbp_regular_{season}.parquet")
    groups=collections.defaultdict(list)
    for batch in pq.ParquetFile(path).iter_batches(columns=["game_id","game_date","team_home","team_away","number_event","period","hs","vs","msg_type","action_type","sub_type","clock"]):
        for row in batch.to_pylist(): groups[row["game_id"]].append(row)
    result=[]
    rejected=0
    for gid,rows in groups.items():
        rows.sort(key=lambda r:r["number_event"])
        f=rows[-1]
        modern=f["msg_type"]==93 and f["action_type"]=="game" and f["sub_type"]=="end" and f["clock"]=="00:00.00" and len(rows)>1 and rows[-2]["msg_type"]==13 and rows[-2]["hs"]==f["hs"] and rows[-2]["vs"]==f["vs"]
        if int(f["period"])<4 or not (f["msg_type"] in (13,99) or modern) or min(int(f["hs"]),int(f["vs"]))<=0 or f["hs"]==f["vs"]:
            rejected+=1;continue
        if any((row["team_home"],row["team_away"],str(row["game_date"])[:10])!=(f["team_home"],f["team_away"],str(f["game_date"])[:10]) for row in rows):
            rejected+=1;continue
        result.append(dict(season=season,game_id=int(gid),date=str(f["game_date"])[:10],home=f["team_home"],away=f["team_away"],hs=int(f["hs"]),vs=int(f["vs"])))
    if len(result)<1169 or len({t for g in result for t in (g["home"],g["away"])})!=30:raise ValueError("insufficient coverage")
    return result,dict(season=season,accepted=len(result),rejected=rejected)
if __name__=="__main__":
    games=[];coverage=[]
    for year in (2024,2025,2026):
        rows,audit=load(year);games.extend(rows);coverage.append(audit)
    from elo_pregame_challenger import prior_ratings
    import hashlib
    manifests=[json.loads(pathlib.Path(f"historical-input/manifest-{year}.json").read_text()) for year in (2024,2025,2026)]
    prior=prior_ratings(games,2027)
    seed=dict(model="elo-v2b",season=2027,ratings=prior,coverage=coverage,archive_sha256={str(m["season"]):m["sha256"] for m in manifests})
    pathlib.Path("elo-seed.json").write_text(json.dumps(seed,sort_keys=True,allow_nan=False))
    print("ELO_SEED="+json.dumps(seed,sort_keys=True,allow_nan=False),flush=True)
    report=dict(coverage=coverage,metrics=evaluate(games),limitations="Regular season archive only; fixed exploratory policies; no injuries, rest or market data. 2024 warmup, 2025 comparison, 2026 holdout.")
    pathlib.Path("elo-results.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))
