"""Research-only cross-endpoint reconciliation: player game logs vs season totals and team game logs."""
import collections, json, pathlib, urllib.request, hashlib
import pyarrow.parquet as pq
STATS=("pts","reb","ast","stl","blk")
def acquire(tag,stem,year):
    path=pathlib.Path(f"career-input/{stem}_{year}.parquet")
    url=f"https://github.com/sportsdataverse/sportsdataverse-data/releases/download/{tag}/{stem}_{year}.parquet"
    with urllib.request.urlopen(url,timeout=60) as response:
        data=response.read(64*1024*1024+1)
    if len(data)>64*1024*1024:raise ValueError("archive size cap")
    path.write_bytes(data)
    return path,hashlib.sha256(data).hexdigest()
def reconcile(year):
    player=pathlib.Path(f"career-input/{year}.parquet")
    season,sha=acquire("nba_stats_player_season_stats","player_season_stats",year)
    team,tsha=acquire("nba_stats_team_game_logs","team_game_logs",year)
    counts=collections.Counter();sums=collections.defaultdict(lambda:[0]*len(STATS));scores=collections.Counter()
    for r in pq.read_table(player,columns=["season_type","game_id","team_id","player_id",*STATS]).to_pylist():
        if r["season_type"]!="regular-season":continue
        counts[r["player_id"]]+=1;scores[(r["game_id"],r["team_id"])]+=r["pts"]
        for i,k in enumerate(STATS):sums[r["player_id"]][i]+=r[k]
    official=collections.defaultdict(list);modes=collections.Counter()
    for r in pq.read_table(season,columns=["season_type","measure_type","per_mode","player_id","gp",*STATS]).to_pylist():
        if r["season_type"]!="regular-season":continue
        modes[(str(r["measure_type"]),str(r["per_mode"]))]+=1
        if str(r["measure_type"]).lower()=="base" and str(r["per_mode"]).lower()=="totals":official[r["player_id"]].append(r)
    ts=collections.defaultdict(list)
    for r in pq.read_table(team,columns=["season_type","game_id","team_id","pts"]).to_pylist():
        if r["season_type"]=="regular-season":ts[(r["game_id"],r["team_id"])].append(r["pts"])
    eligible=set(counts)|set(official);good=[];bad=[]
    for pid in sorted(eligible):
        o=official.get(pid,[])
        if len(o)==1 and o[0]["gp"]==counts[pid] and all(o[0][k]==sums[pid][i] for i,k in enumerate(STATS)):good.append(pid)
        else:bad.append(pid)
    keys=set(ts)|set(scores)
    badteams=sum(len(ts.get(k,[]))!=1 or ts[k][0]!=scores.get(k) for k in keys)
    return {"year":year,"season_sha":sha,"team_sha":tsha,"verified_players":good,"mismatched_players":bad,"player_count":len(eligible),"team_game_pairs":len(keys),"team_score_mismatches":badteams,"available_modes":[[a,b,n] for (a,b),n in sorted(modes.items())],"certified_careers":0}
if __name__=="__main__":
    reports=[reconcile(y) for y in range(2004,2027)]
    pathlib.Path("career-reconciliation.json").write_text(json.dumps(reports))
    for r in reports:print(json.dumps({**r,"verified_players":len(r["verified_players"]),"mismatched_players":len(r["mismatched_players"])}))
