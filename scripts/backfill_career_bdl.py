"""Bounded historical BDL acquisition. Explicit execution only; shared admission on every request."""
import argparse,collections,datetime,json,os,pathlib,time,urllib.request,urllib.parse
from zoneinfo import ZoneInfo
STATS=("pts","reb","ast","stl","blk")
def atomic(path,data):
    tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(data,separators=(",",":")));tmp.replace(path)
def positive_minutes(m):
    try:return (sum(float(v)*60**i for i,v in enumerate(reversed(m.split(":")))) if isinstance(m,str) and ":" in m else float(m))>0
    except (ValueError,TypeError):return False
def verify(games,rows):
    eligible={g["id"]:g for g in games if g.get("status")=="Final" and g.get("postseason") is False and not g.get("postponed")}
    if not eligible:raise ValueError("no completed regular-season games")
    totals=collections.defaultdict(lambda:[0,0]);seen=set();out=[]
    for r in rows:
        gid=r["game"]["id"]
        if gid not in eligible:continue
        g=eligible[gid];pid=r["player"]["id"];tid=r["team"]["id"]
        if r["game"]["date"][:10]!=g["date"][:10] or tid not in (g["home_team"]["id"],g["visitor_team"]["id"]) or (gid,pid) in seen:raise ValueError("invalid game/player identity")
        seen.add((gid,pid))
        if not positive_minutes(r.get("min")):
            if any(r.get(k) not in (None,0) for k in STATS):raise ValueError("nonzero DNP statistics")
            continue
        if any(type(r.get(k)) is not int or r[k]<0 for k in STATS):raise ValueError("invalid appearance")
        totals[gid,tid][0]+=r["pts"];totals[gid,tid][1]+=1
        out.append({"game_id":gid,"player_id":pid,"team_id":tid,"date":g["date"][:10],"min":r["min"],**{k:r[k] for k in STATS}})
    for gid,g in eligible.items():
        for side,score in (("home","home_team_score"),("visitor","visitor_team_score")):
            pts,n=totals[gid,g[side+"_team"]["id"]]
            if n<5 or pts!=g[score]:raise ValueError("team totals mismatch")
    return out,len(eligible)
def run(year,cap,root):
    from api_admission import admit
    root.mkdir(exist_ok=True,parents=True)
    file=root/f"{year}.checkpoint.json";final=root/f"{year}.verified.json"
    if final.exists():print("already verified");return
    state=json.loads(file.read_text()) if file.exists() else {"version":1,"season":year,"phase":"games","cursor":None,"seen":[],"games":[],"stats":[]}
    if state["version"]!=1 or state["season"]!=year:raise ValueError("checkpoint mismatch")
    key=os.environ["BALLDONTLIE_API_KEY"]
    requests=0;last=0
    while state["phase"]!="complete" and requests<cap:
        now=datetime.datetime.now(ZoneInfo("America/New_York"))
        if not 6<=now.hour<10:break
        phase=state["phase"];params={"seasons[]":year,"per_page":100}
        if state["cursor"] is not None:params["cursor"]=state["cursor"]
        time.sleep(max(0,13-(time.monotonic()-last)));admit(timeout=10)
        last=time.monotonic();requests+=1
        req=urllib.request.Request("https://api.balldontlie.io/v1/"+phase+"?"+urllib.parse.urlencode(params),headers={"Authorization":key})
        with urllib.request.urlopen(req,timeout=25) as res:p=json.load(res)
        if not isinstance(p.get("data"),list) or not isinstance(p.get("meta"),dict):raise ValueError("invalid response")
        cursor=p["meta"].get("next_cursor")
        if cursor is not None and (type(cursor) is not int or cursor in state["seen"]):raise ValueError("invalid pagination")
        state[phase].extend(p["data"])
        if cursor is None:
            state["phase"]="stats" if phase=="games" else "complete";state["seen"]=[]
        else:state["seen"].append(cursor)
        state["cursor"]=cursor;atomic(file,state)
    if state["phase"]=="complete":
        rows,games=verify(state["games"],state["stats"])
        atomic(final,{"season":year,"games":games,"rows":rows,"verified_score_totals":True,"career_complete":False})
    print(json.dumps({"season":year,"requests":requests,"phase":state["phase"],"games_rows":len(state["games"]),"stats_rows":len(state["stats"]),"verified":final.exists()}))
def test():
    g={"id":1,"status":"Final","postseason":False,"postponed":False,"date":"2025-11-01","home_team":{"id":1},"visitor_team":{"id":2},"home_team_score":50,"visitor_team_score":50}
    rows=[{"game":{"id":1,"date":g["date"]},"team":{"id":t},"player":{"id":t*10+i},"min":"20:00","pts":10,"reb":1,"ast":1,"stl":0,"blk":0} for t in (1,2) for i in range(5)]
    assert len(verify([g],rows)[0])==10
    for bad in (rows[:-1],rows+[rows[0]]):
        try:verify([g],bad)
        except ValueError:pass
        else:raise AssertionError("invalid coverage accepted")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--execute",action="store_true");p.add_argument("--season",type=int,default=2025);p.add_argument("--max-requests",type=int,default=10);a=p.parse_args();test()
    if a.execute:
        if not 2003<=a.season<=2025 or not 1<=a.max_requests<=10:raise ValueError("backfill bounds")
        run(a.season,a.max_requests,pathlib.Path(".career-bdl-cache"))
    else:print("offline verification tests passed; zero provider requests")
