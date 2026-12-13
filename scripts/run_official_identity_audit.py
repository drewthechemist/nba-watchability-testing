"""Lightweight official injury identity audit; no player-stat or odds downloads."""
import os,json,time,urllib.request,urllib.parse
from datetime import datetime
from zoneinfo import ZoneInfo
from collections import Counter
from official_injury_audit import fetch_recent,audit
from official_injury_match import parse,match
from api_admission import admit

def main():
    key=os.environ["BALLDONTLIE_API_KEY"]
    now=datetime.now(ZoneInfo("America/New_York"))
    url,published,text=fetch_recent(now)
    rows,rejects=parse(text)
    if not rows or rejects or dict(Counter(r["status"].title() for r in rows))!=audit(text)["status_line_counts"]:
        raise RuntimeError("Official extraction incomplete")
    dates=sorted({r["date"] for r in rows})
    if len(dates)>7:raise RuntimeError("Unexpected report date range")
    last=0; calls=0
    def fetch(path,params):
        nonlocal last,calls
        result=[];seen=set()
        for _ in range(20):
            time.sleep(max(0,13-(time.monotonic()-last)))
            admit()
            last=time.monotonic();calls+=1
            req=urllib.request.Request("https://api.balldontlie.io"+path+"?"+urllib.parse.urlencode(params,doseq=True),headers={"Authorization":key})
            with urllib.request.urlopen(req,timeout=25) as response:
                p=json.load(response)
            if not isinstance(p["data"],list):raise RuntimeError("Invalid data")
            result.extend(p["data"])
            cursor=p.get("meta",{}).get("next_cursor")
            if cursor is None:return result
            if cursor in seen:raise RuntimeError("Repeated cursor")
            seen.add(cursor);params={**params,"cursor":cursor}
        raise RuntimeError("Pagination limit reached")
    games=fetch("/v1/games",{"dates[]":dates,"per_page":100})
    roster=fetch("/v1/players/active",{"per_page":100})
    if not games or not roster or len({g["id"] for g in games})!=len(games) or len({p["id"] for p in roster})!=len(roster):
        raise RuntimeError("Incomplete or duplicate provider identity dataset")
    accepted,unmatched=match(rows,games,roster)
    coverage=len(accepted)/len(rows)
    print(json.dumps({"official_identity_audit":{"source":url,"published_at":published.isoformat(),"dates":dates,"games":len(games),"roster":len(roster),"api_requests":calls,"extracted":len(rows),"matched":len(accepted),"coverage":round(coverage,4),"unmatched":unmatched,"matched_statuses":dict(Counter(r["status"] for r in accepted.values()))}},indent=2),flush=True)
    for (g,p),r in list(accepted.items())[:5]:
        print(json.dumps({"game_id":g,"player_id":p,**{k:r[k] for k in ("date","matchup","team","name","status")}}))
    if coverage<.9 or unmatched.get("conflicting_status"):
        raise SystemExit("Identity coverage gate failed")
    print("Identity coverage gate passed; no public labels enabled.")
if __name__=="__main__":main()
