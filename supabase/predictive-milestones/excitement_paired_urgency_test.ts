import {auditTargets} from "./excitement_target_audit.ts";
import {blendedSeconds,deadlineStatus,replayUrgency} from "./excitement_player_urgency_replay.ts";
Deno.test("historical rate moderates short runs",()=>{
 if(blendedSeconds(8,120,4,16,32)!==120||blendedSeconds(8,120,4,16,0)!==null)throw Error("prior");
});
Deno.test("crossing interval respects exact deadline",()=>{
 if(deadlineStatus(80,100,90)!=="censored"||deadlineStatus(90,null,90)!=="miss"||
 deadlineStatus(60,90,90)!=="hit"||deadlineStatus(60,null,90)!=="pending")throw Error("interval");
});
const date="2026-12-20";
function raw(extra:number[][],audit=false){
 const data=[[0,12],[60,16],[120,20],...extra];
 const boxes=data.map(([dt,pts])=>({game_id:1,game_date:date,observed_at:1000+dt,box:{
 game_id:1,period:2,observed_at:1000+dt,players:[{team_id:4,player_id:3,pts,reb:1,ast:1,minutes_played:8+dt/60}]}}));
 const games=data.map(([dt])=>({game_id:1,period:2,at:1000+dt,elapsed:800+dt,home:40,away:40,rating:70,paused:false}));
 return replayUrgency(games,boxes,[{as_of:date,through:"2026-12-19",players:{"3":{games:20,points_per_game:16,minutes_per_game:32,rebounds_per_game:1,assists_per_game:1}}}],"embedded_preferred",audit);
}
function replay(extra:number[][]){return raw(extra).overall;
}
Deno.test("longer deadline gets followup without rewriting baseline miss",()=>{
 const a=replay([[210,22],[240,24]]);
 if(a.misses!==1||a.paired.blended_120s.hits!==1||a.observed_crossings)throw Error(JSON.stringify(a));
});
Deno.test("straddled crossing scores only unambiguous deadline",()=>{
 const a=replay([[200,22],[230,24]]);
 if(a.censor_reasons.deadline_straddled!==1||a.paired.baseline.unknown!==1||a.paired.blended_120s.hits!==1)throw Error(JSON.stringify(a));
});
Deno.test("missing followup and gaps remain unresolved",()=>{
 if(replay([]).censor_reasons.archive_end_or_no_followup!==1||replay([[260,24]]).censor_reasons.observation_gap!==1)throw Error("gap");
});
Deno.test("correction closes extended followup",()=>{
 const a=replay([[210,22],[220,21],[240,24]]);
 if(a.misses!==1||a.paired.blended_120s.unknown!==1)throw Error(JSON.stringify(a));
});

Deno.test("gap audit recovers below-target evidence without changing issuance",()=>{
 const a=raw([[260,22]],true),b=raw([[260,22]]);
 if(a.overall.misses!==1||b.overall.censored!==1||JSON.stringify(a.predictions[0].alert)!==JSON.stringify(b.predictions[0].alert))throw Error("issuance");
});
Deno.test("gap audit never overrides a correction or ambiguous crossing",()=>{
 if(raw([[260,19]],true).overall.censored!==1||raw([[260,24]],true).overall.censored!==1)throw Error("gap");
});
const final={game:{id:1,date},player:{id:3},pts:24};
Deno.test("final totals cannot turn an unresolved deadline into a hit",()=>{
 const a=raw([]);
 const audit=auditTargets(a.predictions,[final],{"1":date});
 if(audit.unresolved.reached!==1||a.predictions[0].status!=="censored")throw Error("deadline");
});
Deno.test("final audit rejects wrong dates, regressions and duplicate identities",()=>{
 const p=raw([]).predictions;
 if(auditTargets(p,[final],{}).total.missing!==1||auditTargets(p,[{...final,pts:18}],{"1":date}).total.conflict!==1)throw Error("identity");
 let rejected=false;
 try{auditTargets(p,[final,final],{"1":date});}catch{rejected=true;}
 if(!rejected)throw Error("duplicate");
});

import {tail,summarizeWindows} from "./excitement_windows.ts";
Deno.test("unit and clustered count distributions preserve the zero mass",()=>{
 if(Math.abs(tail(1,1,false)-(1-Math.exp(-1)))>1e-10||
 Math.abs(tail(2,2,true)-(1-1.2*Math.exp(-1)))>1e-10)throw Error("mass");
});
Deno.test("more time helps, higher targets hurt",()=>{
 for(const scoring of [true,false])for(let n=1;n<20;n++){
 if(tail(2,n,scoring)>tail(3,n,scoring)+1e-12||tail(2,n,scoring)<tail(2,n+1,scoring))throw Error("order");
 }
});
Deno.test("evaluates each horizon even after a baseline miss",()=>{
 const a=replay([[180,22],[210,23],[240,24]]).window_scores;
 if(a[0].misses!==1||a[1].hits!==1||a[2].hits!==1||a[2].alert_hits_with_30s_below_target_evidence!==1)throw Error(JSON.stringify(a));
});
Deno.test("a crossing spanning a cutoff is unknown, never an automatic miss",()=>{
 const a=replay([[160,22],[220,24]]).window_scores;
 if(a[0].unknown!==1||a[0].adaptive_brier!==null||a[1].hits!==1)throw Error("interval");
});
Deno.test("forecast values are independent of outcomes",()=>{
 const read=(x:number[][])=>JSON.stringify(raw(x).predictions[0].window.estimates);
 if(read([])!==read([[180,24]])||read([])!==read([[180,20]]))throw Error("leak");
});
Deno.test("gap analysis stays separate from strict results",()=>{
 const extra=[[260,22]];
 if(raw(extra).overall.window_scores[1].unknown!==1||raw(extra,true).overall.window_scores[1].misses!==1)throw Error("gap");
});
Deno.test("unknown alerts remain visible in denominator",()=>{
 const a=summarizeWindows([{below:0,crossed:null,warningFloor:0,estimates:[{seconds:60,decay:.5,prior:.2,adaptive:.7}]}])[0];
 if(a.unknownAlerts!==1||a.falseAlarms||a.alertHits||a.prior_brier!==null)throw Error("unknown");
});
Deno.test("Brier scores compare identical resolved rows",()=>{
 const a=summarizeWindows([{below:60,crossed:null,warningFloor:60,estimates:[{seconds:60,decay:.5,prior:.25,adaptive:.75}]}])[0];
 if(a.prior_brier!==.0625||a.adaptive_brier!==.5625||a.falseAlarms!==1)throw Error("score");
});

import {watchContext} from "./excitement_watch_context.ts";
Deno.test("decaying projection stays between hot pace and history",()=>{
 const estimates=raw([]).predictions[0].window.estimates;
 if(estimates.length!==3||estimates.some(e=>!(e.prior<e.decay&&e.decay<e.adaptive)))throw Error("decay");
});
const live={game_id:1,observed_at:1110,paused:false,critical:false,rating:55};
const other={...live,game_id:2,rating:80};
Deno.test("watch context uses only fresh information at issuance",()=>{
 const rows=raw([]).predictions;
 const f={at:1110,games:[live,other],signals:[]};
 if(watchContext([f,{...f,at:1121,games:[]}],rows).groups.other_game.count!==1||
    watchContext([{...f,at:1121}],rows).groups.no_feed.count!==1||
    watchContext([{...f,games:[{...live,observed_at:1089}]}],rows).groups.no_feed.count!==1)throw Error("as of");
});
Deno.test("critical finishes are protected even when ranked lower",()=>{
 const f={at:1110,games:[live,{...other,rating:45,critical:true}],signals:[]};
 if(watchContext([f],raw([]).predictions).groups.protected_finish.count!==1)throw Error("finish");
});
