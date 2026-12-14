"""Hosted version compatibility smoke; no provider credentials or real feed writes."""
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
from copy import deepcopy
from publish_feeds import submit,validate
from star_attribution import explain
from star_power_formula import LEGACY,PREMIUM,score
from adaptive_injuries import make_baseline,refresh_row,WEIGHTS
from run_adaptive_injuries import read_feed

def main():
    now=datetime.now(timezone.utc)
    eastern=now.astimezone(ZoneInfo("America/New_York"))
    at=now-timedelta(minutes=1)
    tip=min(now+timedelta(minutes=30),eastern.replace(hour=23,minute=59,second=59,microsecond=0))
    if at.astimezone(ZoneInfo("America/New_York")).date()!=eastern.date() or tip<=now:
        raise RuntimeError("Run within Eastern service day")
    original=read_feed()
    roster={i:{"first_name":"Synthetic","last_name":str(i),"team":{"abbreviation":"BOS" if i<=2 else "NYK"}} for i in range(1,5)}
    top=[(45.12345,0,1),(20.23456,1,2),(35.34567,1,3),(15.45678,1,4)]
    for model in (LEGACY,PREMIUM):
        a=explain(top,roster,{1:"out"},"BOS @ NYK",100,model)
        factors={"competitive":80,"quality":70,"form":50,"close_tendency":50,"star_availability":score(top,model),"market_competitiveness":70,"pace_proxy":60}
        row={"game_id":999999999,"matchup":"BOS @ NYK","score":round(sum(factors[k]*WEIGHTS[k] for k in factors)/100,1),"coverage_weight":100,"tipoff":tip.isoformat(),"components":{k:round(v,1) for k,v in factors.items()},"injury_notes":[{"name":"Synthetic 1","team":"BOS","status":"out","source":"BALLDONTLIE injury feed","observed_at":at.isoformat(),"game_specific":False}],"injury_observed_at":at.isoformat(),"star_attribution":a}
        baseline=make_baseline(row,factors,top,model)
        before={"schema":1,"date":str(eastern.date()),"captured_at":at.isoformat(),"model":model,"complete_remaining_slate":True,"predictions":[row]}
        after={**before,"predictions":[refresh_row(row,baseline,{1:"available"},now,model)]}
        replay={"schema":1,"captured_at":at.isoformat(),"model":"replay-v0.1","predictions":[]}
        pair={"pregame":before,"replay":replay,"dry_run":True}
        validate("pregame",before,now)
        validate("pregame",after,now,injury_refresh=True)
        submit(pair,401,secret="intentionally-invalid-smoke-test")
        assert submit(pair)=={"status":"validated","pregame":1,"replay":0}
        print("PASS authenticated full feed dry run",model,flush=True)
        refresh={"injury_refresh":{"expected":before,"updated":after},"dry_run":True}
        assert submit(refresh)=={"status":"validated"}
        print("PASS authenticated injury dry run",model,flush=True)
        for field in ("version","weighted","score","identity"):
            bad=deepcopy(refresh);p=bad["injury_refresh"]["updated"];g=p["predictions"][0]
            if field=="version":p["model"]=PREMIUM if model==LEGACY else LEGACY
            if field=="weighted":g["star_attribution"]["players"][0]["weighted_production"]+=5
            if field=="score":g["score"]=99
            if field=="identity":g["star_attribution"]["players"][0]["name"]="Wrong"
            submit(bad,400)
        print("PASS tamper and version mismatch rejection",model,flush=True)
        # Compare-and-swap expected feed is synthetic and cannot match live production.
        submit({**refresh,"dry_run":False},403)
        print("PASS injury write lock",model,flush=True)
        if model==PREMIUM:
            # Empty incomplete slate cannot replace the actual complete slate if lock regresses.
            # Do NOT issue a valid full non-dry-run pair: that RPC lacks an expected-feed CAS.
            # The deployed hard-coded premium lock is verified by source inspection separately.
            print("NOTE premium full write lock verified via deployed source; no live pair write probe",flush=True)
    assert read_feed()==original,"Concurrent pregame change; inspect"
    print("PASS production pregame unchanged",flush=True)
if __name__=="__main__":main()
