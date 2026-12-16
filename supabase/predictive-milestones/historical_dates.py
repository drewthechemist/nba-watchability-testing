"""Export verified calendar dates from the same raw archives used for replay.
Read-only research: no NBA provider credentials or production services.
"""
import argparse, collections, json, pathlib
import pyarrow.parquet as pq

def date_index(rows):
    dates=collections.defaultdict(set)
    for row in rows:
        day=row["game_date"]
        if day is None or row["game_id"] is None: raise ValueError("missing game date or ID")
        dates[int(row["game_id"])].add(day.isoformat())
    if not dates or any(len(days)!=1 for days in dates.values()):
        raise ValueError("ambiguous game dates")
    return {str(gid):next(iter(days)) for gid,days in sorted(dates.items())}

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--season",type=int,choices=(2024,2025),required=True)
    args=p.parse_args()
    source=pathlib.Path(f"historical-input/pbp_regular_{args.season}.parquet")
    rows=(row for batch in pq.ParquetFile(source).iter_batches(columns=["game_id","game_date"]) for row in batch.to_pylist())
    dates=date_index(rows)
    if len(dates)!=1230: raise ValueError(f"expected 1230 archive games, found {len(dates)}")
    output=pathlib.Path("historical-output");output.mkdir(exist_ok=True)
    (output/f"dates-{args.season}.json").write_text(json.dumps(dates,sort_keys=True))
    print(json.dumps({"season":args.season,"games":len(dates),"first":min(dates.values()),"last":max(dates.values())}))
