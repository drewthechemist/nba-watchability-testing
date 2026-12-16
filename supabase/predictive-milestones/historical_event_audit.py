"""Audit event schema and coverage before constructing V4 features.
Read-only; never infer on-court status from scoring events.
"""
import argparse, collections, json, pathlib
import pyarrow.parquet as pq

def audit(path):
    pf=pq.ParquetFile(path)
    names=pf.schema_arrow.names
    required=["game_id","number_event","secs_game","period","msg_type","action_type","sub_type"]
    if not set(required)<=set(names): raise ValueError("missing event fields")
    candidates=[n for n in names if any(s in n.lower() for s in ("player","lineup","foul","shot","minute","substitut","starter","team","person"))]
    cols=list(dict.fromkeys(required+candidates))
    counts=collections.Counter()
    populated=collections.defaultdict(collections.Counter)
    examples=collections.defaultdict(list)
    games=set()
    for batch in pf.iter_batches(columns=cols):
        for r in batch.to_pylist():
            games.add(int(r["game_id"]))
            k="|".join(str(r[n]) for n in ("msg_type","action_type","sub_type"))
            counts[k]+=1
            for n in candidates:
                if r[n] is not None and r[n]!="": populated[k][n]+=1
            if len(examples[k])<3:
                examples[k].append({n:r[n] for n in cols})
    return {"schema":str(pf.schema_arrow),"games":len(games),"rows":pf.metadata.num_rows,
            "candidate_fields":candidates,"event_types":[{"type":k,"count":v,"populated":dict(populated[k]),"examples":examples[k]} for k,v in counts.most_common()]}

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--season",type=int,choices=(2024,2025),required=True)
    args=p.parse_args()
    report=audit(pathlib.Path(f"historical-input/pbp_regular_{args.season}.parquet"))
    if report["games"]!=1230: raise ValueError("incomplete archive")
    output=pathlib.Path("historical-output");output.mkdir(exist_ok=True)
    (output/f"event-audit-{args.season}.json").write_text(json.dumps(report,indent=2,default=str))
    print(json.dumps({k:report[k] for k in ("games","rows","candidate_fields")}))
