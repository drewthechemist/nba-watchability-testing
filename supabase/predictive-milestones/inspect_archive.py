"""Inspect actual archive scoring semantics before implementing replay reconstruction."""
import json, pathlib, collections
import pyarrow.parquet as pq
p=pathlib.Path("historical-input/pbp_regular_2024.parquet")
f=pq.ParquetFile(p)
cols=[n for n in ["game_id","game_id_nba","gameid","date","game_date","event_num","number_event","msg_type","period","clock","secs_game","team_abb","description","shot_pts","hs","vs","player1_name","shot_pts_home","shot_pts_away","action_type","sub_type","shot_result","time_actual","side"] if n in f.schema_arrow.names]
print("columns",f.schema_arrow.names)
counts=collections.Counter()
samples=collections.defaultdict(list)
for batch in f.iter_batches(columns=cols,batch_size=32768):
    for r in batch.to_pylist():
        key=(r.get("msg_type"),r.get("action_type"),r.get("shot_result"))
        counts[key]+=1
        if len(samples[key])<2:
            samples[key].append(r)
print("event counts",json.dumps(counts.most_common(50),default=str))
for k,n in counts.most_common(50):
    print("sample",json.dumps({"key":k,"count":n,"rows":samples[k]},default=str))
