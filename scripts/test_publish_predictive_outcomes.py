import unittest
from publish_predictive_outcomes import publish
from test_reconcile_predictive_snapshot import fixture
class Test(unittest.TestCase):
    def test_submit_only_verified_tracked_games(self):
        f=fixture(); sent=[]
        def send(body):
            sent.append(body)
            if "predictive_context" in body:return {"status":"context","games":[{"game_id":1,"observed":True,"players":[20]},{"game_id":2,"observed":True,"players":[]},{"game_id":3,"observed":True,"players":[10]}]}
            return {"status":"ingested","games":len(body["predictive_outcomes"])}
        result=publish({g["id"]:g for g in f["games"]},f["stats"],f["cutoff"],send)
        self.assertEqual(result,{"tracked":3,"ingested":2,"unresolved":1})
        self.assertEqual([g["game_id"] for g in sent[1]["predictive_outcomes"]],[1,2])
        self.assertEqual(sent[1]["predictive_outcomes"][1]["outcomes"],[{"player_id":10,"final_points":51}])
        self.assertFalse(sent[1]["dry_run"])
    def test_empty_context(self):
        calls=[]
        def send(body):
            calls.append(body)
            return {"status":"context","games":[]}
        self.assertEqual(publish({},[],"2026-12-17",send)["ingested"],0)
        self.assertEqual(len(calls),1)
if __name__=="__main__":unittest.main()
