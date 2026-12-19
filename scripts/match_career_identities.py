"""Match provider identities by exact dated five-category box-score fingerprints.
Research only. Never match by numeric ID equality or fuzzy names alone.
"""
import argparse, collections, datetime, json, pathlib
import pyarrow.parquet as pq
STATS=("pts","reb","ast","stl","blk")
def signature(date,row):
    vals=tuple(row.get(k) for k in STATS)
    if not all(type(v) is int and v>=0 for v in vals):return None
    return (date,*vals)
def date_only(v):
    try:return datetime.date.fromisoformat(str(v)[:10]).isoformat()
    except ValueError:return None
def match(bdl,nba):
    # Compare only dates present in both providers; never use future games.
    bdates={s[0] for rows in bdl.values() for s in rows}
    ndates={s[0] for rows in nba.values() for s in rows}
    common=bdates&ndates
    index=collections.defaultdict(set)
    for pid,rows in nba.items():
        for s in rows:
            if s[0] in common and sum(s[1:])>=10:index[s].add(pid)
    tentative={};ambiguous=0;insufficient=0
    for pid,rows in bdl.items():
        seq={s for s in rows if s[0] in common}
        informative={s for s in seq if sum(s[1:])>=10}
        if len(informative)<5:insufficient+=1;continue
        votes=collections.Counter(n for s in informative for n in index.get(s,()))
        ranked=votes.most_common(2)
        if not ranked:insufficient+=1;continue
        n,count=ranked[0]
        other=ranked[1][1] if len(ranked)>1 else 0
        target={s for s in nba[n] if s[0] in common}
        # Require exact full overlapping date/stat sequence, including scoreless appearances.
        if count<5 or count-other<4 or seq!=target:ambiguous+=1;continue
        tentative[pid]={"nba_id":n,"matched_appearances":len(seq),"informative_matches":count,"runner_up_matches":other}
    reverse=collections.Counter(x["nba_id"] for x in tentative.values())
    result={pid:x for pid,x in tentative.items() if reverse[x["nba_id"]]==1}
    # Secondary tier: exact sequence with at least three informative dates,
    # unique candidate across every overlapping dated signature (including low production).
    # Remains separately labeled research-only until independent identity verification.
    full_index=collections.defaultdict(set)
    for nid,rows in nba.items():
        for s in rows:
            if s[0] in common:full_index[s].add(nid)
    secondary={}
    for pid,rows in bdl.items():
        if pid in result:continue
        seq={s for s in rows if s[0] in common}
        if len(seq)<5 or len({s[0] for s in seq if sum(s[1:])>=10})<3:continue
        candidates=set.intersection(*(full_index[s] for s in seq))
        candidates={nid for nid in candidates if {s for s in nba[nid] if s[0] in common}==seq}
        if len(candidates)!=1:continue
        nid=next(iter(candidates))
        if nid in {x["nba_id"] for x in result.values()}:continue
        secondary[pid]={"nba_id":nid,"matched_appearances":len(seq),"informative_matches":sum(sum(s[1:])>=10 for s in seq),"tier":"secondary_requires_independent_verification"}
    counts=collections.Counter(x["nba_id"] for x in secondary.values())
    secondary={pid:x for pid,x in secondary.items() if counts[x["nba_id"]]==1}
    return result,{"secondary_candidates":secondary,"bdl_players":len(bdl),"nba_players":len(nba),"common_dates":len(common),"matched":len(result),"ambiguous_or_mismatch":ambiguous,"insufficient":insufficient,"collision_rejected":len(tentative)-len(result)}
def load(cache,path):
    b=collections.defaultdict(set);n=collections.defaultdict(set);names=collections.defaultdict(set)
    raw=json.loads(pathlib.Path(cache).read_text());cutoff=raw["through"]
    for row in raw["rows"]:
        d=date_only(row["game"]["date"]);m=row.get("min")
        try:
            played=float(m)>0 if ":" not in str(m) else sum(float(v)*60**i for i,v in enumerate(reversed(m.split(":"))))>0
        except (ValueError,TypeError):played=False
        s=signature(d,row)
        if d and d<=cutoff and played and s:b[row["player"]["id"]].add(s)
    for row in pq.read_table(path,columns=["season_type","player_id","player_name","game_date",*STATS]).to_pylist():
        d=date_only(row["game_date"]);s=signature(d,row)
        if row["season_type"]=="regular-season" and d and d<=cutoff and s:n[row["player_id"]].add(s);names[row["player_id"]].add(row["player_name"])
    return b,n,names
def test():
    a={(f"2026-11-{i:02}",10+i,3,2,1,0) for i in range(1,9)}
    z={(f"2026-11-{i:02}",30+i,4,3,0,1) for i in range(1,9)}
    b={1:a,2:z,3:set(list(a)[:2])}
    m,r=match(b,{99:a,100:z})
    assert m[1]["nba_id"]==99 and m[2]["nba_id"]==100 and 3 not in m
    assert not match({1:a},{99:a,100:a})[0]
    assert not match({1:a},{99:a|{("2026-11-01",0,0,0,0,0)}})[0]
if __name__=="__main__":
    test()
    p=argparse.ArgumentParser();p.add_argument("cache");p.add_argument("parquet");a=p.parse_args()
    b,n,names=load(a.cache,a.parquet);m,report=match(b,n)
    secondary=report.pop("secondary_candidates")
    report["secondary_candidates_count"]=len(secondary)
    for x in [*m.values(),*secondary.values()]:x["nba_names"]=sorted(names[x["nba_id"]])
    pathlib.Path("career-identity-research.json").write_text(json.dumps({"report":report,"mapping":m,"secondary_candidates":secondary},indent=2))
    print(json.dumps(report))
