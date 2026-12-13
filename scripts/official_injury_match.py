"""Conservative fixed-column official report extraction.
Never carry a matchup/team across page boundaries. Unknown rows are rejected.
Audit-only until verified against actual report rows.
"""
import re,unicodedata
from datetime import datetime
from collections import defaultdict,Counter

def normalize(s):
    return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))

def parse(text):
    rows=[]; rejects=Counter()
    for page in text.split("\f"):
        columns=None; date=None; matchup=None; team=None
        for line in page.splitlines():
            labels=["Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"]
            positions=[line.find(label) for label in labels]
            if all(p>=0 for p in positions) and positions==sorted(set(positions)):
                columns=positions;date=matchup=team=None;continue
            if columns is None:continue
            fields=[line[a:b].strip() for a,b in zip(columns,columns[1:]+[len(line)])]
            raw_date,_,raw_match,raw_team,name,status,reason=fields
            if raw_date:
                try:date=datetime.strptime(raw_date,"%m/%d/%Y").date().isoformat()
                except ValueError:
                    date=matchup=team=None
            if raw_match:
                m=re.fullmatch(r"([A-Z]{2,4})@([A-Z]{2,4})",raw_match.replace(" ",""))
                matchup=" @ ".join(m.groups()) if m else None
                team=None
            if raw_team:team=raw_team
            if status not in {"Out","Questionable","Doubtful","Probable","Available"}:continue
            if not (date and matchup and team and "," in name and reason):
                rejects["missing_context"]+=1;continue
            last,first=name.split(",",1)
            if not last.strip() or not first.strip():
                rejects["invalid_name"]+=1;continue
            rows.append(dict(date=date,matchup=matchup,team=team,name=first.strip()+" "+last.strip(),status=status.lower(),reason=reason))
    return rows,dict(rejects)

def match(rows,games,roster):
    """Match date, ordered matchup, full team name and unique current roster identity."""
    index=defaultdict(list); people=defaultdict(list)
    for g in games:
        h,a=g["home_team"],g["visitor_team"]
        index[(g["date"][:10],a["abbreviation"]+" @ "+h["abbreviation"])].append(g)
    for p in roster:
        t=p.get("team") or {}
        people[(t.get("id"),normalize(str(p.get("first_name") or "")+" "+str(p.get("last_name") or "")))].append(p)
    result=defaultdict(list); rejects=Counter()
    for r in rows:
        gs=index.get((r["date"],r["matchup"]),[])
        if len(gs)!=1:rejects["game_identity"]+=1;continue
        g=gs[0]
        ts=[g[k] for k in ("home_team","visitor_team") if normalize(g[k].get("full_name") or "")==normalize(r["team"])]
        if len(ts)!=1:rejects["team_identity"]+=1;continue
        ps=people.get((ts[0]["id"],normalize(r["name"])),[])
        if len(ps)!=1:rejects["player_identity"]+=1;continue
        result[(g["id"],ps[0]["id"])].append(r)
    accepted={}
    for key,rs in result.items():
        if len({r["status"] for r in rs})!=1:rejects["conflicting_status"]+=1;continue
        accepted[key]=rs[0]
    return accepted,dict(rejects)

if __name__=="__main__":
    import unittest
    def line(*v):
        return "".join(str(x).ljust(w) for x,w in zip(v,[14,15,12,30,30,20,60]))
    class Test(unittest.TestCase):
        def test_pages(self):
            header=line("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason")
            good=line("12/12/2026","8:00 PM","ATL@BOS","Atlanta Hawks","Example, Star","Out","Injury/Illness")
            orphan=line("","","","","Other, Star","Out","Injury/Illness")
            rows,rejects=parse("\n".join([header,good])+"\f"+header+"\n"+orphan)
            self.assertEqual(len(rows),1)
            self.assertEqual(rejects["missing_context"],1)
            self.assertEqual(rows[0]["name"],"Star Example")
        def test_match(self):
            a=dict(id=1,abbreviation="ATL",full_name="Atlanta Hawks")
            b=dict(id=2,abbreviation="BOS",full_name="Boston Celtics")
            g=dict(id=3,date="2026-12-12",home_team=b,visitor_team=a)
            p=dict(id=4,first_name="Star",last_name="Example",team=a)
            r=dict(date=g["date"],matchup="ATL @ BOS",team=a["full_name"],name="Star Example",status="out")
            self.assertIn((3,4),match([r],[g],[p])[0])
            self.assertFalse(match([r,{**r,"status":"available"}],[g],[p])[0])
            self.assertFalse(match([{**r,"team":"Boston Celtics"}],[g],[p])[0])
    unittest.main()
