"""Five fixed games, one admitted request each. No raw payload retention."""
import json,re,os,urllib.request,urllib.parse,subprocess
from collections import Counter
from api_admission import admit
GAMES=[21718258,21718259,21718260,21718261,21718262]
def clock(period,value):
    if type(period) is not int or period<1 or not isinstance(value,str):return None
    m=re.fullmatch(r"(\d{0,2}):(\d{2}(?:\.\d+)?)",value)
    if m and float(m[2])<60:s=int(m[1] or 0)*60+float(m[2])
    elif re.fullmatch(r"\d+(?:\.\d+)?",value):s=float(value)
    else:return None
    length=300 if period>4 else 720
    if not 0<=s<=length:return None
    return ((period-1)*720 if period<=4 else 2880+(period-5)*300)+length-s
def summarize(raw,gid):
    data=raw.get("data")
    if not isinstance(data,list) or not data or len(data)>5000 or raw.get("meta",{}).get("next_cursor") is not None:raise ValueError("incomplete plays")
    counts=Counter(); samples=[]; previous=None; last_order=-1
    for p in data:
        counts["events"]+=1
        if p.get("game_id")!=gid:counts["identity_errors"]+=1;previous=None;continue
        order=p.get("order")
        if type(order) is not int or order<=last_order:counts["order_errors"]+=1;previous=None;continue
        last_order=order
        t=clock(p.get("period"),p.get("clock"))
        if t is None:counts["invalid_clocks"]+=1;continue
        h,a=p.get("home_score"),p.get("away_score")
        if any(type(x) is not int or x<0 for x in (h,a)):counts["invalid_scores"]+=1;previous=None;continue
        if previous:
            pt,pp,po,pc,ph,pa=previous
            if h<ph or a<pa:counts["score_decreases"]+=1
            if t<pt:
                delta=round(pt-t,3);counts["clock_reversals"]+=1
                counts["cross_period_reversals" if pp!=p["period"] else "same_period_reversals"]+=1
                counts["over_5s" if delta>5 else "at_most_5s"]+=1
                if len(samples)<8:samples.append({"previous_order":po,"order":order,"previous_period":pp,"period":p["period"],"previous_clock":pc,"clock":p["clock"][:20],"backward_seconds":delta})
        previous=(t,p["period"],order,p["clock"][:20],h,a)
    return {"game_id":gid,"counts":dict(counts),"samples":samples}
def main():
    key=os.environ["BALLDONTLIE_API_KEY"]
    for gid in GAMES:
        admit()
        req=urllib.request.Request("https://api.balldontlie.io/v1/plays?"+urllib.parse.urlencode({"game_id":gid}),headers={"Authorization":key})
        with urllib.request.urlopen(req,timeout=20) as r:raw=json.load(r)
        print(json.dumps(summarize(raw,gid),sort_keys=True),flush=True)
        result=subprocess.run(['node','--experimental-strip-types','supabase/functions/live-collector/play_benchmark.ts'],input=json.dumps(raw),text=True,capture_output=True,timeout=60)
        if result.returncode:raise RuntimeError('benchmark failed')
        print(result.stdout.strip(),flush=True)
if __name__=="__main__":main()
