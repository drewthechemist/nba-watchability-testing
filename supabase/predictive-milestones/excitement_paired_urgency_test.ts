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
