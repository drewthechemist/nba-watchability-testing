"""Research career profiles from matched NBA identities. Never marks career coverage certified."""
import collections,json,pathlib
import pyarrow.parquet as pq
STATS=("pts","reb","ast","stl","blk")
def build():
    mapping=json.loads(pathlib.Path("career-identity-research.json").read_text())["mapping"]
    reverse={v["nba_id"]:k for k,v in mapping.items()}
    audits=json.loads(pathlib.Path("career-audit.json").read_text())
    groups=collections.defaultdict(list);seasons=collections.defaultdict(set);zero=collections.Counter()
    for a in audits:
        year=a["year"]
        if year>=2027:continue # current year comes from the verified BDL cache
        if any(a[k] for k in ("invalid_rows","duplicate_rows","incomplete_game_groups")):raise ValueError("invalid historical source")
        for row in pq.read_table(f"career-input/{year}.parquet",columns=["season_type","player_id","min",*STATS]).to_pylist():
            if row["season_type"]!="regular-season" or row["player_id"] not in reverse:continue
            pid=reverse[row["player_id"]];groups[pid].append(tuple(row[k] for k in STATS));seasons[pid].add(year)
            if row["min"]==0:zero[pid]+=1
    cache=json.loads(pathlib.Path(".nba-player-cache/2026.json").read_text())
    profiles={}
    for pid,v in mapping.items():
        rows=groups[pid][:]
        for row in cache["rows"]:
            if str(row["player"]["id"])!=pid:continue
            try:
                m=row["min"];played=float(m)>0 if ":" not in str(m) else sum(float(x)*60**i for i,x in enumerate(reversed(m.split(":"))))>0
            except (TypeError,ValueError):played=False
            if played and all(type(row.get(k)) is int and row[k]>=0 for k in STATS):rows.append(tuple(row[k] for k in STATS))
        if not rows:continue
        profiles[pid]={"games":len(rows),"average":{k:sum(r[i] for r in rows)/len(rows) for i,k in enumerate(STATS)},"high":{k:max(r[i] for r in rows) for i,k in enumerate(STATS)},"first_observed_season":min(seasons[pid],default=2027),"historical_zero_minute_rows":zero[pid],"career_complete":False}
    report={"profiles":len(profiles),"player_games":sum(p["games"] for p in profiles.values()),"earliest_archive_season":min(a["year"] for a in audits),"through":cache["through"],"certified_careers":0,"limitations":["debut verification pending","independent schedule and box-score reconciliation pending","historical minutes rounded","usage rights pending"]}
    pathlib.Path("career-profile-research.json").write_text(json.dumps({"report":report,"profiles":profiles}))
    print(json.dumps(report))
if __name__=="__main__":build()
