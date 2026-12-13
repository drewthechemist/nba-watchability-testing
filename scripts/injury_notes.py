"""Conservative injury labels. Provider-level reports are not game-specific official confirmations."""
from collections import defaultdict
from datetime import datetime
import statistics
def stamp(v):
    try:
        d=datetime.fromisoformat(str(v).replace("Z","+00:00"))
        return d if d.tzinfo else None
    except (ValueError,TypeError): return None
def index(rows):
    by=defaultdict(list)
    for r in rows:
        pid=(r.get("player") or {}).get("id")
        if isinstance(pid,int): by[pid].append(r)
    result={}
    for pid,rs in by.items():
        statuses={str(r.get("status") or "").strip().lower() for r in rs}
        if len(statuses)!=1: continue # conflicting records cannot substantiate an absence
        status=statuses.pop()
        if status in ("out","questionable","doubtful","probable","injured","available"):
            result[pid]=status
    return result
def notes(team_ids,stars,roster,injury,observed_at):
    out=[]
    for tid in team_ids:
        # Keep the two highest-rated players before any injury adjustment.
        for value,factor,pid in sorted(stars.get(tid,[]),key=lambda x:(-x[0],x[2]))[:2]:
            status=injury.get(pid)
            if status not in ("out","questionable","doubtful","probable","injured"): continue
            p=roster.get(pid,{})
            name=" ".join(str(p.get(k) or "").strip() for k in ("first_name","last_name")).strip()
            if not name or not p.get("first_name") or not p.get("last_name"): continue
            out.append({"name":name,"team":str((p.get("team") or {}).get("abbreviation") or ""),"status":status,"source":"BALLDONTLIE injury feed","observed_at":observed_at,"game_specific":False})
    return out
if __name__=="__main__":
    import unittest
    class Test(unittest.TestCase):
        def test_conflict(self):
            self.assertEqual(index([{"player":{"id":1},"status":"Out"},{"player":{"id":1},"status":"Questionable"}]),{})
        def test_labels(self):
            roster={1:{"first_name":"Example","last_name":"Star","team":{"abbreviation":"ABC"}},2:{"first_name":"Other","last_name":"Star","team":{"abbreviation":"ABC"}},3:{"first_name":"Reserve","last_name":"Player"}}
            stars={10:[(30,0,1),(25,.5,2),(15,0,3)]}
            n=notes([10],stars,roster,{1:"out",2:"questionable",3:"out"},"2026-12-12T12:00:00-05:00")
            self.assertEqual([x["status"] for x in n],["out","questionable"])
            self.assertFalse(n[0]["game_specific"])
            self.assertEqual(n[0]["name"],"Example Star")
    unittest.main()
