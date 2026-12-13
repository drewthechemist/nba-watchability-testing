"""Audit official NBA report layout and provenance; do not publish unverified rows."""
import re, subprocess, tempfile, urllib.request
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
ET=ZoneInfo("America/New_York")
BASE="https://ak-static.cms.nba.com/referee/injury/"
def report_url(d):
    return BASE+"Injury-Report_"+d.strftime("%Y-%m-%d_%I_%M%p")+".pdf"
def fetch_recent(now):
    slot=now.replace(minute=now.minute//15*15,second=0,microsecond=0)
    for i in range(9):
        d=slot-timedelta(minutes=15*i)
        url=report_url(d)
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Hooptensity research"}),timeout=10) as r:
                if r.geturl()!=url: continue
                data=r.read(8000001)
            if len(data)>8000000 or not data.startswith(b"%PDF-"):continue
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"report.pdf";p.write_bytes(data)
                text=subprocess.check_output(["pdftotext","-layout",str(p),"-"],timeout=15).decode("utf-8")
            header=re.search(r"Injury Report:\s*(\d{2}/\d{2}/\d{2}\s+\d{2}:\d{2}\s+[AP]M)",text)
            if not header:continue
            published=datetime.strptime(header[1],"%m/%d/%y %I:%M %p").replace(tzinfo=ET)
            if published!=d:continue
            return url,published,text
        except (OSError,ValueError,subprocess.SubprocessError):continue
    raise RuntimeError("No recent official report could be verified")
def audit(text):
    # Discovery only: count status-bearing lines and layout headers, not assign players.
    statuses={}
    for line in text.splitlines():
        m=re.search(r"\s{2,}(Out|Doubtful|Questionable|Probable|Available)\s{2,}",line)
        if m:statuses[m[1]]=statuses.get(m[1],0)+1
    return {"status_line_counts":statuses,"page_count":len(re.findall(r"Page\s+\d+\s+of\s+\d+",text)),"has_matchup_header":bool(re.search(r"Game Date\s+Game Time\s+Matchup",text)),"not_submitted":text.count("NOT YET SUBMITTED")}
if __name__=="__main__":
    import json
    url,published,text=fetch_recent(datetime.now(ET))
    result={"source":url,"published_at":published.isoformat(),**audit(text)}
    print(json.dumps(result,indent=2))
    if not result["page_count"] or not result["has_matchup_header"]:raise SystemExit("Layout not verified")
    print("Source discovery only: no player status promoted to confirmed.")
