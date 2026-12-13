"""Collect only successful main-branch manual or scheduled pregame runs; never extract executable files."""
import os,json,subprocess,tempfile,zipfile
from pathlib import Path
from datetime import datetime
from evaluate_predictions import evaluate,stamp
root=Path("archive")
snapdir=root/"snapshots"; internal=root/"internal"
snapdir.mkdir(exist_ok=True); internal.mkdir(exist_ok=True)
def api(path):
    return json.loads(subprocess.check_output(["gh","api",path]))
def write(path,data):
    path.write_text(json.dumps(data,indent=2,sort_keys=True)+"\n")
repo=os.environ["REPO"]
runs=[r for event in ("workflow_dispatch","schedule") for r in api(f"repos/{repo}/actions/workflows/pregame-v04.yml/runs?branch=main&status=success&event={event}&per_page=100")["workflow_runs"] if r["event"]==event and r["head_branch"]=="main" and r["conclusion"]=="success"]
outcome_file=internal/"outcomes.json"
outcomes={g["id"]:g for g in json.loads(outcome_file.read_text())} if outcome_file.exists() else {}
latest_outcome=internal/"outcome_watermark.json"
watermark=json.loads(latest_outcome.read_text()) if latest_outcome.exists() else ""
for run in sorted(runs,key=lambda r:r["created_at"]):
    rid=run["id"]; attempt=run["run_attempt"]; name=f"predictions-{rid}-{attempt}"
    dest=snapdir/f"{rid}-{attempt}.json"
    if dest.exists(): continue
    artifacts=api(f"repos/{repo}/actions/runs/{rid}/artifacts?per_page=100")["artifacts"]
    if not any(a["name"]==name and not a["expired"] for a in artifacts): continue
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["gh","run","download",str(rid),"--repo",repo,"--name",name,"--dir",tmp],check=True)
        p=Path(tmp)/"predictions.json"
        s=json.loads(p.read_text())
        if str(s["run_id"])!=str(rid) or str(s["run_attempt"])!=str(attempt) or s["commit"]!=run["head_sha"]: raise ValueError("Artifact provenance mismatch")
        captured=stamp(s["captured_at"])
        if not stamp(run["created_at"])<=captured<=stamp(run["updated_at"]): raise ValueError("Invalid snapshot time")
        if any(stamp(r["tipoff"])<=captured for r in s["predictions"]): raise ValueError("Late prediction")
        o=Path(tmp)/"outcomes.json"
        if o.exists() and s["captured_at"]>=watermark:
            for g in json.loads(o.read_text()):
                if g["status"]=="Final": outcomes[g["id"]]=g
            watermark=s["captured_at"]
        replay_path=Path(tmp)/"replays.json"
        if replay_path.exists():
            replay=json.loads(replay_path.read_text())
            if stamp(replay["captured_at"])!=captured: raise ValueError("Replay snapshot timestamp mismatch")
            allowed={"game_id","matchup","date","score","coverage_weight"}
            if any(set(r)!=allowed for r in replay["predictions"]): raise ValueError("Unexpected replay fields")
            target=root/"replays.json"
            if not target.exists() or stamp(json.loads(target.read_text())["captured_at"])<captured:
                write(target,replay)
        write(dest,s)
write(outcome_file,list(outcomes.values()))
write(latest_outcome,watermark)
snapshots=[json.loads(p.read_text()) for p in snapdir.glob("*.json")]
write(root/"evaluation.json",evaluate(snapshots,list(outcomes.values())))
if snapshots:
    s=max(snapshots,key=lambda x:stamp(x["captured_at"]))
    write(root/"latest.json",{"schema":1,"date":s["date"],"captured_at":s["captured_at"],"model":s["model"],"complete_remaining_slate":s["complete_remaining_slate"],"predictions":[{k:r[k] for k in ("game_id","tipoff","matchup","score","coverage_weight","components","injury_notes","injury_observed_at","star_attribution") if k in r} for r in s["predictions"]]})
else:
    write(root/"latest.json",{"schema":1,"predictions":[],"notice":"No validated snapshot available"})
    (snapdir/".keep").touch()
print(f"Archived {len(snapshots)} snapshots; {len(outcomes)} final outcomes")
