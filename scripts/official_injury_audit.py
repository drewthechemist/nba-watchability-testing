"""Audit official NBA report layout and provenance; do not publish unverified rows."""
import re, subprocess, tempfile, urllib.request, urllib.error
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
ET=ZoneInfo("America/New_York")
BASE="https://ak-static.cms.nba.com/referee/injury/"
def report_url(d):
    return BASE+"Injury-Report_"+d.strftime("%Y-%m-%d_%I_%M%p")+".pdf"
def fetch_recent(now):
    slot=now.replace(minute=now.minute//15*15,second=0,microsecond=0)
    failures=[]
    for i in range(9):
        d=slot-timedelta(minutes=15*i)
        url=report_url(d)
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Hooptensity research"}),timeout=10) as r:
                if r.geturl()!=url: failures.append("redirect"); continue
                data=r.read(8000001)
            if len(data)>8000000 or not data.startswith(b"%PDF-"):failures.append("invalid_pdf");continue
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"report.pdf";p.write_bytes(data)
                text=subprocess.check_output(["pdftotext","-layout",str(p),"-"],timeout=15).decode("utf-8")
            header=re.search(r"Injury Report:\s*(\d{2}/\d{2}/\d{2}\s+\d{2}:\d{2}\s+[AP]M)",text)
            if not header:failures.append("missing_header");continue
            published=datetime.strptime(header[1],"%m/%d/%y %I:%M %p").replace(tzinfo=ET)
            if published!=d:failures.append("timestamp_mismatch");continue
            return url,published,text
        except FileNotFoundError as e:
            if e.filename=="pdftotext": raise RuntimeError("Missing pdftotext executable") from e
            failures.append("FileNotFoundError")
        except (OSError,ValueError,subprocess.SubprocessError) as e:
            failures.append("HTTP "+str(e.code) if isinstance(e,urllib.error.HTTPError) else type(e).__name__)
    raise RuntimeError("No recent official report could be verified: "+str(failures))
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
    from official_injury_match import parse
    from collections import Counter
    rows,rejects=parse(text)
    parsed=dict(Counter(r["status"].title() for r in rows))
    expected=result["status_line_counts"]
    total=sum(expected.values())
    coverage=len(rows)/total if total else 0
    print(json.dumps({"parsed_counts":parsed,"expected_counts":expected,"coverage":round(coverage,4),"rejections":rejects},indent=2))
    # Small diagnostic sample only; not a publishable injury feed.
    for r in rows[:3]:
        print(json.dumps({k:r[k] for k in ("date","matchup","team","name","status")}))
    if not total or coverage<0.90 or any(v>expected.get(k,0) for k,v in parsed.items()):
        # Header/column diagnostics reveal layout without dumping the source document.
        for line in text.splitlines():
            if "Game Date" in line and "Matchup" in line:
                print("HEADER:",repr(line));break
        # Inspect spacing on each page without publishing the full report.
        for i,page in enumerate(text.split("\f")):
            if not page.strip():continue
            print("PAGE",i+1)
            lines=page.splitlines()
            for line in lines:
                if "Game Date" in line and "Matchup" in line:
                    print("COLUMNS",repr(line));break
            found=0
            for line in lines:
                if re.search(r"\s{2,}(Out|Doubtful|Questionable|Probable|Available)\s{2,}",line):
                    # Retain layout but omit medical reason.
                    m=re.search(r"\s{2,}(Out|Doubtful|Questionable|Probable|Available)\s{2,}",line)
                    print("ROW",repr(line[:m.end(1)]))
                    found+=1
                    if found>=3:break
        raise SystemExit("Extraction coverage gate failed")
    print("Extraction coverage gate passed; identity matching and manual source comparison still required.")
