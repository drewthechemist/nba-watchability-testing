"""Use existing authenticated gateway and already fetched final stats."""
from predictive_outcomes import derive
from publish_feeds import submit

def publish(games,stats,cutoff,send=submit):
    response=send({"predictive_context":True,"dry_run":False})
    if response.get("status")!="context" or not isinstance(response.get("games"),list):
        raise RuntimeError("Invalid predictive context")
    tracked={}
    for g in response["games"]:
        gid=g["game_id"]; players=g["players"]
        if type(gid)!=int or gid<=0 or gid in tracked or not isinstance(players,list) or any(type(p)!=int or p<=0 for p in players):
            raise ValueError("Invalid tracked identity")
        tracked[gid]=set(players)
    rows=derive(games,stats,cutoff,tracked)
    for i in range(0,len(rows),200):
        batch=rows[i:i+200]
        if send({"predictive_outcomes":batch,"dry_run":False})!={"status":"ingested","games":len(batch)}:
            raise RuntimeError("Unexpected ingestion response")
    return {"tracked":len(tracked),"ingested":len(rows),"unresolved":len(tracked)-len(rows)}

def smoke(send=submit):
    send({"predictive_context":True,"dry_run":False},401,secret="intentionally-invalid-predictive-smoke")
    result=send({"predictive_context":True,"dry_run":False})
    assert result.get("status")=="context" and isinstance(result.get("games"),list)
    assert send({"predictive_outcomes":[],"dry_run":True})=={"status":"validated"}
    assert send({"predictive_outcomes":[],"dry_run":False})=={"status":"ingested","games":0}
    print("PASS: hosted authentication, context, dry run and empty ingestion; no synthetic records")

if __name__=="__main__":smoke()
