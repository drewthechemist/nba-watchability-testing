"""Hosted publication gateway smoke test; synthetic dry runs only."""
from datetime import datetime,timezone
from zoneinfo import ZoneInfo
from publish_feeds import submit,smoke

smoke()
now=datetime.now(timezone.utc)
p={"schema":1,"service_date":now.astimezone(ZoneInfo("America/New_York")).date().isoformat(),
   "observed_at":now.isoformat(),"first_tip":None,"last_tip":None,"game_count":0}
b={"dry_run":True,"operating_plan":p}
submit(b,401,secret="intentionally-invalid-smoke-test")
assert submit(b)=={"status":"validated","games":0}
submit({"dry_run":True,"operating_plan":{**p,"game_count":2}},400)
submit({**b,"live":{}},400)
print("PASS: hosted operating-plan authentication, valid dry run, invalid schedule and extra field rejection")
