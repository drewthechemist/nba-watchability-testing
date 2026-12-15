import collections,json
import pyarrow.parquet as pq
f=pq.ParquetFile("historical-input/pbp_regular_2026.parquet")
cols=[n for n in ["game_id","number_event","period","clock","secs_game","msg_type","action_type","sub_type","description","hs","vs","shot_pts","team_abb","player1_name"] if n in f.schema_arrow.names]
groups=collections.defaultdict(list)
for batch in f.iter_batches(columns=cols):
 for r in batch.to_pylist(): groups[r["game_id"]].append(r)
ends=collections.Counter(); examples={}
for rows in groups.values():
 rows.sort(key=lambda r:r["number_event"])
 r=rows[-1]; key=(r["msg_type"],r["action_type"],r["sub_type"],r["clock"]);ends[key]+=1
 if key not in examples:examples[key]=rows[-4:]
print("end signatures",json.dumps(ends.most_common(20),default=str))
for key,n in ends.most_common(10): print("end example",json.dumps(examples[key],default=str))
