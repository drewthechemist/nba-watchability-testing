"""End-to-end offline evaluation of a captured observation cohort and final stat cache."""
import json
from pathlib import Path
from predictive_outcomes import derive,evaluate

def reconcile(snapshot):
    games={g["id"]:g for g in snapshot["games"]}
    tracked={gid:set() for gid in snapshot["observed_game_ids"]}
    alerts=snapshot["alerts"]
    for a in alerts:
        tracked.setdefault(a["game_id"],set()).add(a["player_id"])
    outcomes=derive(games,snapshot["stats"],snapshot["cutoff"],tracked)
    verified={g["game_id"] for g in outcomes}
    # Alert-only games can resolve precision but cannot establish full recall.
    coverage=set(snapshot["observed_game_ids"])
    report=evaluate(outcomes,alerts)
    cohort=evaluate([g for g in outcomes if g["game_id"] in coverage], [a for a in alerts if a["game_id"] in coverage])
    for policy in report:
        report[policy]["observed_cohort_recall"]=cohort[policy]["observed_cohort_recall"]
        report[policy]["missed_observed_milestones"]=cohort[policy]["missed_observed_milestones"]
    return {"schema":1,"verified_games":len(verified),"observed_games":len(coverage),"verified_observed_games":len(coverage & verified),"unresolved_games":sorted(set(tracked)-verified),"policies":report}

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("snapshot",type=Path)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    args.output.write_text(json.dumps(reconcile(json.loads(args.snapshot.read_text())),allow_nan=False,indent=2))
