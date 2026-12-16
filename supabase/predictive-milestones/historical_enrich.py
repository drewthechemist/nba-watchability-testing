"""Build V4 enriched historical replays using event-causal exposure.
Retain only games passing both scoring and lineup reconstruction.
No provider calls, no production writes.
"""
import argparse, collections, json, pathlib
import pyarrow.parquet as pq
from reconstruct import reconstruct
from historical_exposure import Exposure

def enrich(rows):
    rows=sorted(rows,key=lambda r:r["number_event"])
    game=reconstruct(rows)
    ex=Exposure()
    obs=iter(game["observations"])
    current=next(obs,None)
    last_sample=-100
    scoring_started=False
    for row in rows:
        ex.push(row)
        t=int(row["secs_game"])
        if int(row["hs"])+int(row["vs"])>0: scoring_started=True
        if scoring_started and t-last_sample>=15 and row["clock"] and not row["clock"].startswith("00:00"):
            if current is None or current["now"]!=t+100: raise ValueError("sample alignment mismatch")
            if current["row"]["period"]!=row["period"] or current["row"]["clock"]!=row["clock"] or current["row"]["home_score"]!=row["hs"] or current["row"]["away_score"]!=row["vs"]: raise ValueError("sample state mismatch")
            for player in current["box"]["players"]:
                pid=player["player_id"]
                if pid not in ex.team: raise ValueError("scorer missing from exposure")
                player.update(ex.snapshot(pid))
            current=next(obs,None)
            last_sample=t
    if current is not None: raise ValueError("unmatched scoring sample")
    if ex.period<4 or ex.last!=2880+max(0,ex.period-4)*300: raise ValueError("incomplete terminal exposure")
    # Include all players with positive observed playing time, including zero-point appearances.
    players={p["player_id"]:p for p in game["final"]["players"]}
    for pid,seconds in ex.seconds.items():
        if seconds>0 and pid not in players:
            player={"player_id":pid,"name":str(pid),"pts":0,"reb":0,"ast":0,"stl":0,"blk":0,"fg3m":0}
            players[pid]=player
    for pid,p in players.items():
        if ex.seconds[pid]<=0: raise ValueError("scorer missing playing time")
        p.update(ex.snapshot(pid))
    game["final"]["players"]=list(players.values())
    game["date"]=str(rows[0]["game_date"])
    return game

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--season",type=int,choices=(2024,2025),required=True)
    args=p.parse_args()
    cols=["game_id","game_date","team_home","team_away","number_event","secs_game","period","hs","vs","player1_name","player2_name","team_abb","msg_type","shot_pts","clock","action_type","sub_type","lineup_home","lineup_away"]
    groups=collections.defaultdict(list)
    for batch in pq.ParquetFile(pathlib.Path(f"historical-input/pbp_regular_{args.season}.parquet")).iter_batches(columns=cols):
        for row in batch.to_pylist(): groups[row["game_id"]].append(row)
    out=pathlib.Path("historical-output");out.mkdir(exist_ok=True)
    rejected=collections.Counter();accepted=zero=positive=0
    with (out/f"enriched-{args.season}.ndjson").open("w") as f:
        for gid,rows in sorted(groups.items()):
            try: game=enrich(rows)
            except (ValueError,TypeError,KeyError,AttributeError) as err:
                rejected[str(err)]+=1;continue
            accepted+=1
            zero+=sum(p["pts"]==0 for p in game["final"]["players"])
            positive+=sum(p["pts"]>=50 for p in game["final"]["players"])
            f.write(json.dumps(game,separators=(",",":"))+"\n")
    report={"total_games":len(groups),"accepted":accepted,"rejected":dict(rejected),"zero_point_appearances":zero,"milestone_performances":positive,"coverage":accepted/len(groups) if groups else 0}
    (out/f"enriched-report-{args.season}.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
    if len(groups)!=1230 or report["coverage"]<.95 or positive==0 or zero==0: raise ValueError("insufficient enriched replay coverage")
