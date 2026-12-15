"""Reconstruct scoring-only trajectories from audited historical play-by-play.
Strictly reject unexplained score changes. Synthetic game-clock sampling, not wall-clock polling.
"""
import argparse, collections, json, pathlib, re
import pyarrow.parquet as pq

def reconstruct(rows):
    rows=sorted(rows,key=lambda r:r["number_event"])
    first=rows[0]; gid=int(first["game_id"]); home=first["team_home"]; away=first["team_away"]
    players={}; teams={}; hs=vs=0; last=-1; observations=[]; last_sample=-100
    for r in rows:
        t=int(r["secs_game"]); period=int(r["period"])
        if t<last: raise ValueError("clock reversal")
        last=t
        h=int(r["hs"]); v=int(r["vs"]); dh=h-hs; dv=v-vs
        if dh<0 or dv<0 or (dh and dv): raise ValueError("score correction")
        match=re.fullmatch(r"(\d+) (.+)",r["player1_name"] or "")
        # Non-scoring events can identify a player on the opposite side (e.g. fouls).
        # Assign scoring identity only from reconciled positive score changes.
        if match and (dh or dv) and r["team_abb"] in (home,away):
            pid=int(match[1]); name=match[2]
            if pid in teams and teams[pid]!=r["team_abb"]: raise ValueError("scoring team identity")
            teams[pid]=r["team_abb"]
            players.setdefault(pid,dict(player_id=pid,name=name,pts=0,reb=0,ast=0,stl=0,blk=0,fg3m=0))
        if dh or dv:
            pts=dh+dv
            if not match or r["msg_type"] not in (1,3) or pts!=r["shot_pts"] or pts not in (1,2,3) or (r["msg_type"]==3 and pts!=1) or (r["msg_type"]==1 and pts==1) or r["team_abb"]!=(home if dh else away): raise ValueError("unexplained scoring")
            p=players[int(match[1])];p["pts"]+=pts;p["fg3m"]+=int(pts==3)
        hs,vs=h,v
        # Sample only in-progress clocks, with a synthetic 15-game-second cadence.
        if t-last_sample>=15 and r["clock"] and not r["clock"].startswith("00:00") and players:
            observed=t+100
            observations.append(dict(now=observed,row=dict(game_id=gid,matchup=away+" @ "+home,score=0,period=period,clock=r["clock"],home_score=h,away_score=v,reasons=[],critical=False),box=dict(game_id=gid,observed_at=observed,players=[dict(p) for p in players.values()])))
            last_sample=t
    terminal=rows[-1]
    legacy_end=terminal["msg_type"] in (13,99)
    modern_end=(terminal["msg_type"]==93 and terminal.get("action_type")=="game" and terminal.get("sub_type")=="end" and terminal["clock"]=="00:00.00" and len(rows)>1 and rows[-2]["msg_type"]==13 and rows[-2]["period"]==terminal["period"] and rows[-2]["hs"]==hs and rows[-2]["vs"]==vs)
    if period<4 or not (legacy_end or modern_end): raise ValueError("incomplete game")
    if sum(p["pts"] for pid,p in players.items() if teams[pid]==home)!=hs or sum(p["pts"] for pid,p in players.items() if teams[pid]==away)!=vs: raise ValueError("final score mismatch")
    if not observations: raise ValueError("empty observations")
    return dict(game_id=gid,observations=observations,final=dict(game_id=gid,observed_at=last+101,players=list(players.values())))

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--season",type=int,choices=(2024,2025,2026),default=2024)
    args=parser.parse_args()
    path=pathlib.Path(f"historical-input/pbp_regular_{args.season}.parquet")
    cols=["game_id","team_home","team_away","number_event","secs_game","period","hs","vs","player1_name","team_abb","msg_type","shot_pts","clock","action_type","sub_type"]
    groups=collections.defaultdict(list)
    for batch in pq.ParquetFile(path).iter_batches(columns=cols):
        for row in batch.to_pylist(): groups[row["game_id"]].append(row)
    rejected=collections.Counter(); count=0; milestones=collections.Counter()
    output=pathlib.Path("historical-output");output.mkdir(exist_ok=True)
    with (output/"replay.ndjson").open("w") as out:
        for gid,rows in sorted(groups.items()):
            try: game=reconstruct(rows)
            except (ValueError,TypeError,KeyError) as e:
                rejected[str(e)]+=1;continue
            count+=1
            for p in game["final"]["players"]:
                for target in (50,60,70):
                    if p["pts"]>=target:milestones[target]+=1
            out.write(json.dumps(game,separators=(",",":"))+"\n")
    report=dict(total_games=len(groups),accepted=count,rejected=dict(rejected),milestones=dict(milestones),sampling="synthetic 15 game seconds; scoring only")
    (output/"reconstruction.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
