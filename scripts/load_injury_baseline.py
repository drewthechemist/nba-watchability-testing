"""Select only the trusted full-scoring artifact whose capture matches the live feed.
No provider calls; no checkout or extraction of executable artifact contents.
"""
import json,os,subprocess,tempfile,zipfile,io
from pathlib import Path
from publish_feeds import stamp
from run_adaptive_injuries import read_feed
from datetime import datetime,timezone
from adaptive_injuries import due
MAX_ZIP=8_000_000
def api(path):
    return json.loads(subprocess.check_output(["gh","api",path],timeout=30))
def extract(blob,run,feed):
    if len(blob)>MAX_ZIP:raise ValueError("Artifact too large")
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        def read(name):
            matches=[i for i in z.infolist() if i.filename==name]
            if len(matches)!=1 or matches[0].file_size>1_000_000:raise ValueError("Missing or oversized artifact entry")
            return json.loads(z.read(matches[0]))
        baseline=read("injury-baseline.json"); snap=read("predictions.json")
    if str(snap["run_id"])!=str(run["id"]) or str(snap["run_attempt"])!=str(run["run_attempt"]) or snap["commit"]!=run["head_sha"]:raise ValueError("Run identity mismatch")
    at=stamp(baseline["captured_at"])
    if not stamp(run["created_at"])<=at<=stamp(run["updated_at"]):raise ValueError("Artifact capture outside run")
    if at!=stamp(feed["captured_at"]) or at!=stamp(snap["captured_at"]) or baseline["date"]!=feed["date"] or baseline["model"]!=feed["model"]:return None
    if not snap["complete_remaining_slate"]:return None
    return baseline
def main():
    feed=read_feed()
    try:
        if not due(feed,datetime.now(timezone.utc)):
            print("No injury refresh due");return
    except ValueError:
        print("No eligible current pregame feed");return
    repo=os.environ["GITHUB_REPOSITORY"]
    runs=api(f"repos/{repo}/actions/workflows/pregame-v04.yml/runs?branch=main&status=success&per_page=10")["workflow_runs"]
    at=stamp(feed["captured_at"])
    for run in runs:
        if run["head_branch"]!="main" or run["conclusion"]!="success" or run["event"] not in ("schedule","workflow_dispatch"):continue
        if not stamp(run["created_at"])<=at<=stamp(run["updated_at"]):continue
        artifacts=api(f"repos/{repo}/actions/runs/{run['id']}/artifacts?per_page=30")["artifacts"]
        name=f"predictions-{run['id']}-{run['run_attempt']}"
        match=[a for a in artifacts if a["name"]==name and not a["expired"] and a["size_in_bytes"]<=MAX_ZIP]
        if len(match)!=1:continue
        blob=subprocess.check_output(["gh","api",f"repos/{repo}/actions/artifacts/{match[0]['id']}/zip"],timeout=45)
        try: baseline=extract(blob,run,feed)
        except (ValueError,KeyError,zipfile.BadZipFile):
            continue
        if baseline is not None:
            dest=Path("prediction-output/injury-baseline.json");dest.parent.mkdir(exist_ok=True)
            dest.write_text(json.dumps(baseline,allow_nan=False))
            print("Matched full-model baseline");return
    print("Matching baseline unavailable; no provider requests")
if __name__=="__main__":main()
