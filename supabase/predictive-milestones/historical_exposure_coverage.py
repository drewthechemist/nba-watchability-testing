"""Measure usable historical exposure coverage; never silently repair invalid games."""
import argparse, collections, json, pathlib
import pyarrow.parquet as pq
from historical_exposure import Exposure

def assess(path):
    cols=["game_id","number_event","secs_game","period","msg_type","lineup_home","lineup_away","player1_name","player2_name"]
    groups=collections.defaultdict(list)
    for batch in pq.ParquetFile(path).iter_batches(columns=cols):
        for row in batch.to_pylist(): groups[row["game_id"]].append(row)
    rejected=collections.Counter()
    accepted=0
    examples={}
    for gid,rows in sorted(groups.items()):
        ex=Exposure()
        try:
            for row in sorted(rows,key=lambda r:r["number_event"]): ex.push(row)
            if ex.period<4 or ex.last!=2880+max(0,ex.period-4)*300: raise ValueError("incomplete terminal exposure")
        except (ValueError,TypeError,KeyError,AttributeError) as err:
            reason=str(err)
            rejected[reason]+=1
            if reason not in examples:examples[reason]={"game_id":str(gid),"event":str(row["number_event"])}
            continue
        accepted+=1
    return dict(total_games=len(groups),accepted=accepted,rejected=dict(rejected),examples=examples,coverage=accepted/len(groups) if groups else 0)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--season",type=int,choices=(2024,2025),required=True)
    args=p.parse_args()
    report=assess(pathlib.Path(f"historical-input/pbp_regular_{args.season}.parquet"))
    out=pathlib.Path("historical-output");out.mkdir(exist_ok=True)
    (out/f"exposure-coverage-{args.season}.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
