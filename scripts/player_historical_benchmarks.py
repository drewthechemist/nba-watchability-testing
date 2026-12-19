"""Season-to-date player benchmarks from a reconciled v1 statistics cache.
No network access. Missing fields are not imputed. Dates are strictly prior.
"""
from collections import defaultdict
from datetime import date
from statistics import mean, median
from math import ceil, isfinite

FIELDS=("pts","reb","ast","stl","blk","fg3m")
TARGETS={"pts":(30,40,50,60),"reb":(15,20,30),"ast":(10,15,20),"stl":(5,),"blk":(5,),"fg3m":(7,10)}

def played(value):
    if isinstance(value,bool) or value is None:return False
    try:
        if isinstance(value,str) and ":" in value:
            m,s=map(float,value.split(":"))
            return isfinite(m) and isfinite(s) and m>=0 and 0<=s<60 and m+s/60>0
        n=float(value)
        return isfinite(n) and n>0
    except (ValueError,TypeError):return False

def build(payload, as_of, minimum=20):
    cutoff=date.fromisoformat(as_of)
    if type(minimum)!=int or minimum<1:raise ValueError("invalid minimum")
    if payload["version"]!=1 or date.fromisoformat(payload["through"])>=cutoff:
        raise ValueError("cache must precede evaluation date")
    through=date.fromisoformat(payload["through"])
    values=defaultdict(lambda:defaultdict(list)); seen=set()
    for row in payload["rows"]:
        pid=row["player"]["id"]; gid=row["game"]["id"]
        d=date.fromisoformat(row["game"]["date"])
        if any(type(x)!=int or x<=0 for x in (pid,gid)) or (pid,gid) in seen or d>through:
            raise ValueError("invalid cache identity or date")
        seen.add((pid,gid))
        if not played(row.get("min")):continue
        for field in FIELDS:
            v=row.get(field)
            if type(v)==int and v>=0:values[pid][field].append(v)
    players={}
    for pid,fields in sorted(values.items()):
        metrics={}
        for field,items in fields.items():
            n=len(items)
            if n<minimum:continue
            s=sorted(items)
            metrics[field]={"n":n,"mean":round(mean(s),3),"median":median(s),
                "p90":s[ceil(.90*n)-1],"p95":s[ceil(.95*n)-1],"max":s[-1],
                "milestones":{str(t):sum(v>=t for v in s)/n for t in TARGETS[field]}}
        if metrics:players[str(pid)]=metrics
    return {"schema":1,"scope":"season-to-date","season":payload["season"],"through":str(through),
        "as_of":as_of,"minimum":minimum,"players":players}

if __name__=="__main__":
    import argparse,json
    from pathlib import Path
    p=argparse.ArgumentParser()
    p.add_argument("cache",type=Path);p.add_argument("output",type=Path);p.add_argument("--as-of",required=True)
    a=p.parse_args()
    a.output.write_text(json.dumps(build(json.loads(a.cache.read_text()),a.as_of),allow_nan=False,indent=2))
