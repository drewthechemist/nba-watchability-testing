"""Audit official injury identity matching using already fetched schedule and roster.
No official labels are enabled by this audit.
"""
from collections import Counter
from official_injury_audit import fetch_recent,audit
from official_injury_match import parse,match
def verify(games,roster,now,include_records=False):
    url,published,text=fetch_recent(now)
    rows,rejects=parse(text)
    expected=audit(text)["status_line_counts"]
    counts=dict(Counter(r["status"].title() for r in rows))
    if not rows or counts!=expected or rejects:
        raise ValueError("Official extraction incomplete")
    accepted,unmatched=match(rows,games,roster)
    report={"source":url,"published_at":published.isoformat(),"extracted":len(rows),"matched":len(accepted),"coverage":round(len(accepted)/len(rows),4),"unmatched":unmatched,"matched_statuses":dict(Counter(r["status"] for r in accepted.values()))}
    # Diagnostic samples only; no medical reasons or full source report.
    report["sample"]=[{"game_id":g,"player_id":p,**{k:r[k] for k in ("date","matchup","team","name","status")}} for (g,p),r in list(accepted.items())[:5]]
    if include_records:
        if report['coverage']<.9 or unmatched.get('conflicting_status'):
            return report,{},published,url
        return report,accepted,published,url
    return report
