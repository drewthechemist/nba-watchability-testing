"""Hosted synthetic validation. Write probe is deliberately nonmatching and gateway locked."""
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
from copy import deepcopy
from publish_feeds import submit,validate
from star_attribution import explain
from adaptive_injuries import make_baseline,refresh_row,WEIGHTS
from run_adaptive_injuries import read_feed
def main():
    now=datetime.now(timezone.utc)
    eastern=now.astimezone(ZoneInfo("America/New_York"))
    at=now-timedelta(minutes=1)
    tip=min(now+timedelta(minutes=30),eastern.replace(hour=23,minute=59,second=59,microsecond=0))
    if at.astimezone(ZoneInfo("America/New_York")).date()!=eastern.date() or tip<=now:
        raise RuntimeError("Run within Eastern service day")
    roster={i:{"first_name":"Synthetic","last_name":str(i),"team":{"abbreviation":"BOS" if i<=2 else "NYK"}} for i in range(1,5)}
    top=[(30,0,1),(20,1,2),(25,1,3),(15,1,4)]
    a=explain(top,roster,{1:"out"},"BOS @ NYK",100)
    factors={"competitive":80,"quality":70,"form":50,"close_tendency":50,"star_availability":40,"market_competitiveness":70,"pace_proxy":60}
    row={"game_id":999999999,"matchup":"BOS @ NYK","score":round(sum(factors[k]*WEIGHTS[k] for k in factors)/100,1),"coverage_weight":100,"tipoff":tip.isoformat(),"components":factors,"injury_notes":[{"name":"Synthetic 1","team":"BOS","status":"out","source":"BALLDONTLIE injury feed","observed_at":at.isoformat(),"game_specific":False}],"injury_observed_at":at.isoformat(),"star_attribution":a}
    baseline=make_baseline(row,factors,top)
    before={"schema":1,"date":str(eastern.date()),"captured_at":at.isoformat(),"model":"v0.4","complete_remaining_slate":True,"predictions":[row]}
    after={**before,"predictions":[refresh_row(row,baseline,{1:"available"},now)]}
    validate("pregame",after,now,injury_refresh=True)
    pair={"injury_refresh":{"expected":before,"updated":after},"dry_run":True}
    original=read_feed()
    submit(pair,401,secret="intentionally-invalid-smoke-test")
    print("PASS invalid credentials rejected",flush=True)
    assert submit(pair)=={"status":"validated"}
    print("PASS authenticated hosted dry run",flush=True)
    for field in ("score","quality","identity","capture"):
        bad=deepcopy(pair);p=bad["injury_refresh"]["updated"];g=p["predictions"][0]
        if field=="score":g["score"]=99
        if field=="quality":g["components"]["quality"]=71
        if field=="identity":g["star_attribution"]["players"][0]["name"]="Wrong"
        if field=="capture":p["captured_at"]=now.isoformat()
        submit(bad,400)
    print("PASS unrelated and invalid mutations rejected",flush=True)
    submit({**pair,"dry_run":False},403)
    print("PASS production injury write gate disabled",flush=True)
    assert read_feed()==original, "Pregame changed during smoke; inspect concurrent publication"
    print("PASS production pregame feed unchanged",flush=True)
if __name__=="__main__":main()
