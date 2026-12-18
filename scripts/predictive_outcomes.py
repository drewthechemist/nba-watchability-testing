"""Derive private milestone outcomes from reconciled final box scores.
Missing players are never assumed to have scored zero.
"""
from collections import defaultdict
from datetime import date

def derive(games,stats,cutoff,tracked):
    cutoff=date.fromisoformat(str(cutoff))
    grouped=defaultdict(list)
    for row in stats:
        grouped[row["game"]["id"]].append(row)
    result=[]
    for gid,g in sorted(games.items()):
        if g.get("status")!="Final" or g.get("postponed") or g.get("postseason"):continue
        d=date.fromisoformat(g["date"][:10])
        if d>cutoff or gid not in tracked:continue
        teams={g["home_team"]["id"]:g["home_team_score"],g["visitor_team"]["id"]:g["visitor_team_score"]}
        if len(teams)!=2 or any(type(v)!=int or v<0 for v in teams.values()):continue
        totals=defaultdict(int);counts=defaultdict(int);players={};valid=True
        for row in grouped[gid]:
            tid=row["team"]["id"];pid=row["player"]["id"];pts=row.get("pts")
            if tid not in teams or type(pid)!=int or pid<=0 or pid in players or row["game"]["date"][:10]!=str(d) or type(pts)!=int or pts<0:
                valid=False;break
            players[pid]=pts;totals[tid]+=pts;counts[tid]+=1
        if not valid or any(totals[t]!=v or counts[t]<5 for t,v in teams.items()):continue
        result.append({"game_id":gid,"date":str(d),"player_count":len(players),"outcomes":[{"player_id":pid,"final_points":pts} for pid,pts in sorted(players.items()) if pts>=50 or pid in tracked[gid]],"missing_alerted_players":sorted(set(tracked[gid])-players.keys())})
    return result
