"""Derive a private daily operating plan from an already paginated season schedule.
Never infer an empty slate from a missing response. Caller must certify pagination.
"""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
ET=ZoneInfo("America/New_York")

def derive(games, day, observed, *, complete=False):
    if not complete or not isinstance(games,list) or not games:
        raise ValueError("Season schedule unavailable or incomplete")
    if observed.tzinfo is None or observed.astimezone(ET).date()!=day:
        raise ValueError("Invalid observation date")
    seen=set()
    tips=[]
    for g in games:
        gid=g.get("id")
        if type(gid) is not int or gid<=0 or gid in seen:
            raise ValueError("Invalid or duplicate schedule identity")
        seen.add(gid)
        date=g.get("date")
        if not isinstance(date,str) or len(date)<10:
            raise ValueError("Missing game date")
        if date[:10]!=day.isoformat() or g.get("postponed") is True:
            continue
        raw=g.get("datetime")
        if not isinstance(raw,str):
            raise ValueError("Missing tipoff on today's slate")
        tip=datetime.fromisoformat(raw.replace("Z","+00:00"))
        if tip.tzinfo is None or tip.astimezone(ET).date()!=day:
            raise ValueError("Tipoff timezone or date mismatch")
        tips.append(tip.astimezone(timezone.utc))
    if len(tips)>15:
        raise ValueError("Unexpected slate size")
    return {"schema":1,"service_date":day.isoformat(),
            "observed_at":observed.astimezone(timezone.utc).isoformat(),
            "first_tip":min(tips).isoformat() if tips else None,
            "last_tip":max(tips).isoformat() if tips else None,
            "game_count":len(tips)}

if __name__=="__main__":
    from datetime import date
    d=date(2026,12,13)
    now=datetime(2026,12,13,20,tzinfo=timezone.utc)
    rows=[{"id":1,"date":str(d),"datetime":"2026-12-13T17:00:00Z","status":"Final"},
          {"id":2,"date":str(d),"datetime":"2026-12-14T03:00:00Z"},
          {"id":3,"date":str(d),"postponed":True},
          {"id":4,"date":"2026-12-14","datetime":"2026-12-14T23:00:00Z"}]
    p=derive(rows,d,now,complete=True)
    assert p["game_count"]==2 and p["first_tip"]=="2026-12-13T17:00:00+00:00" and p["last_tip"]=="2026-12-14T03:00:00+00:00"
    assert derive(rows[-1:],d,now,complete=True)["game_count"]==0
    for invalid,complete in [(rows,False),([],True),(rows+[rows[0]],True),(rows+[{"id":5,"date":str(d)}],True)]:
        try: derive(invalid,d,now,complete=complete)
        except ValueError: pass
        else: raise AssertionError("Invalid schedule accepted")
    print("PASS: complete slate derivation, completed games retained, postponed games excluded, empty slate and invalid inputs")
