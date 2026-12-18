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

def evaluate(games,alerts):
    """Report observed-cohort metrics; coverage must be established separately."""
    outcomes={(g["game_id"],p["player_id"]):p["final_points"] for g in games for p in g["outcomes"]}
    achieved={k for k,v in outcomes.items() if v>=50}
    reports={}
    for policy in ("baseline","persistent"):
        predicted={(a["game_id"],a["player_id"]) for a in alerts if a["policy"]==policy and a["target"]==50}
        resolved=predicted & outcomes.keys()
        true=resolved & achieved
        false=resolved-achieved
        missed=achieved-predicted
        reports[policy]={"alerts":len(predicted),"resolved":len(resolved),"true_alerts":len(true),"false_alerts":len(false),"unresolved":len(predicted-resolved),"missed_observed_milestones":len(missed),"precision":len(true)/len(resolved) if resolved else None,"observed_cohort_recall":len(true)/len(achieved) if achieved else None}
    return reports
