"""One bounded injury-only execution. Network dependencies are injectable.
No API request without an exact matching full-model baseline and a due game.
"""
import json,os,urllib.request,urllib.parse
from datetime import datetime,timezone
from copy import deepcopy
from adaptive_injuries import due,fetch_targeted,refresh_row
from publish_feeds import validate,stamp,submit
from api_admission import admit
BASE="https://icgtfxtfuhgcnwvldghv.supabase.co"
def run(feed,baseline,now,fetch_page,admission,clock,publish=None):
    rows=due(feed,now)
    if not rows:return {"status":"not_due","games":0}
    if not isinstance(baseline,dict) or baseline.get("schema")!=1 or baseline.get("model")!=feed["model"] or baseline.get("date")!=feed["date"] or stamp(baseline["captured_at"])!=stamp(feed["captured_at"]):
        return {"status":"baseline_unavailable","games":0}
    base={r["game_id"]:r for r in baseline["games"]}
    if len(base)!=len(baseline["games"]):raise ValueError("Duplicate baseline")
    ready=[]
    for row in rows:
        b=base.get(row["game_id"])
        if not b or not row.get("star_attribution"):continue
        old={p["player_id"]:p for p in row["star_attribution"]["players"]}
        if any(row[k]!=b[k] for k in ("game_id","matchup","tipoff")) or set(old)!={p["player_id"] for p in b["players"]}:continue
        if any(p["name"]!=old[p["player_id"]]["name"] or p["team"]!=old[p["player_id"]]["team"] or round(p["production"],4)!=old[p["player_id"]]["production"] for p in b["players"]):continue
        if set(b["factors"])!=set(row["components"]) or any(round(v,1)!=row["components"][k] for k,v in b["factors"].items() if k!="star_availability"):continue
        ready.append(row)
    if not ready:return {"status":"baseline_unavailable","games":0}
    ids={p["player_id"] for r in ready for p in base[r["game_id"]]["players"]}
    reported=fetch_targeted(ids,fetch_page,admission)
    observed=clock()
    if observed<now:raise ValueError("Clock moved backward")
    result=deepcopy(feed); updates={}
    for row in ready:
        if stamp(row["tipoff"])<=observed:continue
        revised=refresh_row(row,base[row["game_id"]],reported,observed,feed["model"])
        if revised is not None:updates[row["game_id"]]=revised
    if not updates:return {"status":"held","games":0}
    result["predictions"]=[updates.get(r["game_id"],r) for r in feed["predictions"]]
    result["predictions"].sort(key=lambda r:(-r["score"],r["game_id"]))
    validate("pregame",result,observed,injury_refresh=True)
    if publish is None:return {"status":"calculated","games":len(updates)}
    return {"status":publish(feed,result),"games":len(updates)}

def json_get(url,headers):
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=25) as r:
        return json.load(r)
def read_feed():
    key=os.environ["HOOP_ANON_JWT"]
    rows=json_get(BASE+"/rest/v1/hoop_feed?kind=eq.pregame&select=payload",{"apikey":key,"Authorization":"Bearer "+key})
    if not isinstance(rows,list) or len(rows)!=1:raise ValueError("Feed unavailable")
    return rows[0]["payload"]
def provider_page(ids,cursor):
    params={"player_ids[]":ids,"per_page":100}
    if cursor is not None:params["cursor"]=cursor
    return json_get("https://api.balldontlie.io/v1/player_injuries?"+urllib.parse.urlencode(params,doseq=True),{"Authorization":os.environ["BALLDONTLIE_API_KEY"]})
def main():
    from pathlib import Path
    if os.environ.get("HOOP_INJURY_ENABLED")!="true":
        print('{"status":"disabled"}');return
    file=Path(os.environ.get("HOOP_INJURY_BASELINE","prediction-output/injury-baseline.json"))
    if not file.is_file():
        print('{"status":"baseline_unavailable"}');return
    baseline=json.loads(file.read_text())
    feed=read_feed()
    def publish(expected,updated):
        dry=os.environ.get("HOOP_INJURY_WRITES")!="true"
        result=submit({"injury_refresh":{"expected":expected,"updated":updated},"dry_run":dry})
        status=result.get("status")
        if status not in (("validated",) if dry else ("published","unchanged")):raise RuntimeError("Unexpected publish status")
        return status
    print(json.dumps(run(feed,baseline,datetime.now(timezone.utc),provider_page,admit,lambda:datetime.now(timezone.utc),publish)),flush=True)
if __name__=="__main__":main()
