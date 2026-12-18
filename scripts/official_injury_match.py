"""Conservative fixed-column official report extraction.
Carry table context across page breaks; downstream identity checks remain mandatory.
Audit-only until verified against actual report rows.
"""
import re,unicodedata
from datetime import datetime
from collections import defaultdict,Counter

def normalize(s):
    return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))

def parse(text):
    rows=[]; rejects=Counter()
    date=matchup=team=None
    # Reports are continuous tables with variable indentation and no repeated headers.
    # Parse semantic tokens from the right, not fixed character offsets.
    status_re=re.compile(r"\s{2,}(Out|Doubtful|Questionable|Probable|Available)\s{2,}(.+)$")
    date_re=re.compile(r"^(\d{2}/\d{2}/\d{4})(?:\s+|$)")
    game_re=re.compile(r"^(\d{1,2}:\d{2}\s*\(ET\))\s+([A-Z]{2,4})\s*@\s*([A-Z]{2,4})(?:\s+|$)")
    team_names={"Atlanta Hawks","Boston Celtics","Brooklyn Nets","Charlotte Hornets","Chicago Bulls","Cleveland Cavaliers","Dallas Mavericks","Denver Nuggets","Detroit Pistons","Golden State Warriors","Houston Rockets","Indiana Pacers","LA Clippers","Los Angeles Clippers","Los Angeles Lakers","Memphis Grizzlies","Miami Heat","Milwaukee Bucks","Minnesota Timberwolves","New Orleans Pelicans","New York Knicks","Oklahoma City Thunder","Orlando Magic","Philadelphia 76ers","Phoenix Suns","Portland Trail Blazers","Sacramento Kings","San Antonio Spurs","Toronto Raptors","Utah Jazz","Washington Wizards"}
    for page in text.split("\f"):
        for line in page.splitlines():
            if "Game Date" in line and "Matchup" in line:
                date=matchup=team=None
                continue
            if re.search(r"Page\s+\d+\s+of\s+\d+",line) or "Injury Report:" in line:continue
            m=status_re.search(line)
            prefix=(line[:m.start()] if m else line).strip()
            d=date_re.match(prefix)
            if d:
                try:date=datetime.strptime(d[1],"%m/%d/%Y").date().isoformat()
                except ValueError:date=None
                matchup=team=None
                prefix=prefix[d.end():].strip()
            g=game_re.match(prefix)
            if g:
                matchup=g[2]+" @ "+g[3];team=None
                prefix=prefix[g.end():].strip()
            elif re.match(r"^\d{1,2}:\d{2}\s*\(ET\)",prefix):
                matchup=team=None
                if m:rejects["unrecognized_matchup"]+=1
                continue
            for name in sorted(team_names,key=len,reverse=True):
                if prefix==name or prefix.startswith(name+"  "):
                    team=name
                    prefix=prefix[len(name):].strip()
                    break
            if "NOT YET SUBMITTED" in prefix:
                team=None
                continue
            if not m:continue
            if not (date and matchup and team and "," in prefix):
                rejects["missing_context"]+=1;continue
            last,first=prefix.split(",",1)
            if not last.strip() or not first.strip() or re.search(r"\s{2,}",prefix) or re.search(r"[\d@():]",prefix):
                rejects["invalid_name"]+=1;continue
            rows.append(dict(date=date,matchup=matchup,team=team,name=first.strip()+" "+last.strip(),status=m[1].lower(),reason=m[2].strip()))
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
        result[(g["id"],ps[0]["id"])].append({**r,"team_id":ts[0]["id"]})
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
            good=line("12/12/2026","8:00 (ET)","ATL@BOS","Atlanta Hawks","Example, Star","Out","Injury/Illness")
            orphan=line("","","","","Other, Star","Out","Injury/Illness")
            rows,rejects=parse("\n".join([header,good])+"\f"+header+"\n"+orphan)
            self.assertEqual(len(rows),1)
            self.assertEqual(rejects["missing_context"],1)
            self.assertEqual(rows[0]["name"],"Star Example")
        def test_continuation(self):
            text="Game Date    Game Time    Matchup   Team   Player Name   Current Status   Reason\n"
            text+="12/12/2026   05:00 (ET)   ATL@BOS   Atlanta Hawks   Example, Star   Out   Injury\n"
            text+="\f    Other, Star   Questionable   Injury\n"
            text+="    Boston Celtics   Third, Star   Available   Injury\n"
            text+="\f06:00 (ET)   HOU@CHI   Chicago Bulls   Fourth, Star   Out   Injury\n"
            rows,_=parse(text)
            self.assertEqual(len(rows),4)
            self.assertEqual(rows[1]["matchup"],"ATL @ BOS")
            self.assertEqual(rows[2]["team"],"Boston Celtics")
            self.assertEqual(rows[3]["matchup"],"HOU @ CHI")
        def test_match(self):
            a=dict(id=1,abbreviation="ATL",full_name="Atlanta Hawks")
            b=dict(id=2,abbreviation="BOS",full_name="Boston Celtics")
            g=dict(id=3,date="2026-12-12",home_team=b,visitor_team=a)
            p=dict(id=4,first_name="Star",last_name="Example",team=a)
            r=dict(date=g["date"],matchup="ATL @ BOS",team=a["full_name"],name="Star Example",status="out")
            self.assertEqual(match([r],[g],[p])[0][(3,4)]["team_id"],1)
            self.assertFalse(match([r,{**r,"status":"available"}],[g],[p])[0])
            self.assertFalse(match([{**r,"team":"Boston Celtics"}],[g],[p])[0])
    unittest.main()
