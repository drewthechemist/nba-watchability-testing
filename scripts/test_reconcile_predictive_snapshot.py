import json,subprocess,sys,tempfile,unittest
from pathlib import Path
from reconcile_predictive_snapshot import reconcile

def fixture():
    games=[];stats=[]
    for gid in (1,2,3,4):
        games.append({"id":gid,"status":"Final","date":"2026-12-17","home_team":{"id":1},"visitor_team":{"id":2},"home_team_score":90,"visitor_team_score":90})
        for tid,values in [(1,[51,12,10,9,8]),(2,[44,15,12,10,9])]:
            for i,pts in enumerate(values):
                if gid==3 and tid==2 and i==4:continue
                stats.append({"game":{"id":gid,"date":"2026-12-17"},"team":{"id":tid},"player":{"id":tid*10+i},"pts":pts})
    alerts=[{"policy":p,"game_id":g,"player_id":i,"target":50} for p,g,i in [("baseline",1,20),("baseline",3,10),("persistent",1,10),("persistent",4,10)]]
    return {"games":games,"stats":stats,"observed_game_ids":[1,2,3],"alerts":alerts,"cutoff":"2026-12-17"}

class EndToEnd(unittest.TestCase):
    def test_cli_and_coverage(self):
        with tempfile.TemporaryDirectory() as d:
            src=Path(d)/"input.json";dst=Path(d)/"report.json"
            src.write_text(json.dumps(fixture()))
            subprocess.run([sys.executable,str(Path(__file__).with_name("reconcile_predictive_snapshot.py")),str(src),str(dst)],check=True)
            result=json.loads(dst.read_text())
        self.assertEqual(result["verified_games"],3)
        self.assertEqual(result["verified_observed_games"],2)
        self.assertEqual(result["unresolved_games"],[3])
        self.assertEqual(result["policies"]["baseline"]["false_alerts"],1)
        self.assertEqual(result["policies"]["baseline"]["unresolved"],1)
        self.assertEqual(result["policies"]["baseline"]["missed_observed_milestones"],2)
        self.assertEqual(result["policies"]["persistent"]["precision"],1)
        self.assertEqual(result["policies"]["persistent"]["observed_cohort_recall"],.5)
    def test_corrected_final(self):
        s=fixture()
        s["stats"][0]["pts"]=49;s["stats"][1]["pts"]=14
        r=reconcile(s)
        self.assertEqual(r["policies"]["persistent"]["false_alerts"],1)
        self.assertEqual(r["policies"]["persistent"]["observed_cohort_recall"],0)
if __name__=="__main__":unittest.main()
