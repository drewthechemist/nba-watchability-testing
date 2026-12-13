from datetime import datetime,timezone
from publish_operating_plan import publish
now=datetime(2026,12,13,16,tzinfo=timezone.utc)
p={"schema":1,"service_date":"2026-12-13","observed_at":now.isoformat(),"first_tip":"2026-12-13T20:00:00Z","last_tip":"2026-12-14T03:00:00Z","game_count":2}
def dry(b):
    assert b=={"operating_plan":p,"dry_run":True}
    return {"status":"validated","games":2}
assert publish(p,now,send=dry)=="validated"
def write(b):
    assert b["dry_run"] is False
    return {"status":"unchanged"}
assert publish(p,now,write=True,send=write)=="unchanged"
for change in [{"game_count":0},{"observed_at":"2026-12-13T17:00:00Z"},{"service_date":"2026-12-12"},{"last_tip":"2026-12-14T12:00:00Z"}]:
    try: publish({**p,**change},now,send=lambda b: (_ for _ in ()).throw(AssertionError("unexpected network")))
    except ValueError: pass
    else: raise AssertionError("Invalid plan accepted")
print("PASS: schedule publishing client, dry-run default, write response and malformed inputs")
