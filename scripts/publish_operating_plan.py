"""Publish an already-derived schedule via the restricted gateway; dry-run by default."""
import json, os
from pathlib import Path
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from publish_feeds import submit, stamp
ET=ZoneInfo("America/New_York")

def validate(p,now):
    if not isinstance(p,dict) or set(p)!={"schema","service_date","observed_at","first_tip","last_tip","game_count"} or type(p["schema"]) is not int or p["schema"]!=1:
        raise ValueError("Invalid operating plan envelope")
    d=now.astimezone(ET).date().isoformat()
    at=stamp(p["observed_at"])
    if p["service_date"]!=d or at.astimezone(ET).date().isoformat()!=d or not 0<=(now-at).total_seconds()<=64800:
        raise ValueError("Invalid operating plan freshness")
    n=p["game_count"]
    if type(n) is not int or not 0<=n<=15: raise ValueError("Invalid game count")
    if n==0:
        if p["first_tip"] is not None or p["last_tip"] is not None: raise ValueError("Invalid empty slate")
    else:
        f,l=stamp(p["first_tip"]),stamp(p["last_tip"])
        if f>l or any(x.astimezone(ET).date().isoformat()!=d for x in (f,l)): raise ValueError("Invalid tipoff window")

def publish(p,now,write=False,send=submit):
    validate(p,now)
    result=send({"operating_plan":p,"dry_run":not write})
    if write:
        if result.get("status") not in ("published","unchanged"): raise RuntimeError("Unexpected publication response")
    elif result!={"status":"validated","games":p["game_count"]}: raise RuntimeError("Unexpected dry-run response")
    return result["status"]

if __name__=="__main__":
    p=json.loads(Path("prediction-output/operating-plan.json").read_text())
    print("Operating plan "+publish(p,datetime.now(timezone.utc),os.environ.get("HOOP_PLAN_WRITES")=="true"))
