"""Research-only audit of public NBA player game-log parquet. No NBA API credentials."""
import collections, hashlib, json, pathlib, urllib.request, argparse
import pyarrow.parquet as pq
def audit(year):
    url=f"https://github.com/sportsdataverse/sportsdataverse-data/releases/download/nba_stats_player_game_logs/player_game_logs_{year}.parquet"
    path=pathlib.Path(f"career-input/{year}.parquet");path.parent.mkdir(exist_ok=True)
    digest=hashlib.sha256();size=0
    with urllib.request.urlopen(url,timeout=60) as response,path.open("wb") as out:
        while chunk:=response.read(1024*1024):
            size+=len(chunk)
            if size>100*1024*1024: raise ValueError("file too large")
            digest.update(chunk);out.write(chunk)
    cols=["season_id","season_type","player_id","player_name","game_id","game_date","team_id","min","pts","reb","ast","stl","blk"]
    table=pq.read_table(path,columns=cols);games=collections.defaultdict(list);seen=set();invalid=duplicates=0;players=set()
    for r in table.to_pylist():
        if r["season_type"]!="regular-season":continue
        if str(r["season_id"])!="2"+str(year-1) or not str(r["game_id"]).startswith("002") or not isinstance(r["player_id"],int) or r["player_id"]<=0 or not isinstance(r["min"],int) or r["min"]<0 or r["min"]>70 or any(not isinstance(r[k],int) or r[k]<0 for k in ("pts","reb","ast","stl","blk")):
            invalid+=1;continue
        key=(r["game_id"],r["player_id"])
        if key in seen:duplicates+=1;continue
        seen.add(key);players.add(r["player_id"]);games[r["game_id"]].append(r)
    incomplete=sum(len({r["team_id"] for r in rows})!=2 or len(rows)<10 for rows in games.values())
    zero_minutes=sum(r["min"]==0 for rows in games.values() for r in rows)
    return dict(year=year,source=url,sha256=digest.hexdigest(),bytes=size,rows=len(seen),games=len(games),players=len(players),invalid_rows=invalid,duplicate_rows=duplicates,incomplete_game_groups=incomplete,zero_minute_rows=zero_minutes,expected_games=1230 if year in (2023,2024,2025,2026) else None,production_approved=False)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("years",nargs="+",type=int);a=p.parse_args()
    reports=[audit(y) for y in a.years]
    pathlib.Path("career-audit.json").write_text(json.dumps(reports,indent=2))
    print(json.dumps(reports))
