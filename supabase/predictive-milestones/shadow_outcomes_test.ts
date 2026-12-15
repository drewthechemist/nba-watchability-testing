import {capture50PointObservations,evaluate50PointGame,type Observation,type FinalGame} from "./shadow_outcomes.ts";
import type {Row} from "./momentum.ts";
import type {History,Sample} from "./player_collection.ts";
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:[],critical:false};
const sample=(points:number,at:number):Sample=>({game_id:1,period:3,home_score:65,away_score:62,observed_at:at,players:[{player_id:1,name:"Test Player",pts:points,reb:0,ast:0,stl:0,blk:0,fg3m:0}]});
const h:History={"1":{current:sample(34,20),previous:sample(30,10)}};
const check=(v:boolean,label:string)=>{if(!v)throw Error(label)};
const first:Observation={game_id:1,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
const cross:Observation={...first,observed_at:60,elapsed:32,points:50,tier:null};
const final:FinalGame={game_id:1,observed_at:120,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
Deno.test("capture structured player identity and emitted tier; reject stale and mismatched observations",()=>{
 const o=capture50PointObservations([row],h,20);
 check(o.length===1&&o[0].player_id===1&&o[0].tier==="high-confidence pursuit","capture");
 check(capture50PointObservations([row],h,51).length===0,"stale");
 check(capture50PointObservations([{...row,home_score:66}],h,20).length===0,"mismatch");
});
Deno.test("final result tracks earliest alert and sampled crossing, deduplicates replay",()=>{
 const r=evaluate50PointGame(1,[first,first,cross],final).results[0];
 check(r.outcome==="hit"&&r.observed_lead_minutes===8,"hit and lead");
 check(r.first_alert?.observed_at===20,"first alert");
});
Deno.test("failed forecasts and missing coverage remain distinct",()=>{
 check(evaluate50PointGame(1,[first],{...final,players:[{player_id:1,points:45}]}).results[0].outcome==="false_alarm","false alarm");
 check(evaluate50PointGame(1,[{...first,tier:null}],final).results[0].outcome==="missed","miss");
 check(evaluate50PointGame(1,[{...first,tier:null}],{...final,coverage:"partial"}).results[0].outcome==="unobserved","partial");
 check(evaluate50PointGame(1,[first],null).status==="unresolved","no final");
 check(evaluate50PointGame(1,[first],final).results[0].observed_lead_minutes===null,"no crossing");
});
Deno.test("reject conflicting duplicates and nonmonotone or mismatched final data",()=>{
 for(const [samples,f] of [
 [[first,{...first,points:35}],final],
 [[cross,first],final],
 [[first],{...final,game_id:2}],
 [[cross],{...final,players:[{player_id:1,points:45}]}],
 ] as [Observation[],FinalGame][]){
 let rejected=false;try{evaluate50PointGame(1,samples,f)}catch{rejected=true}check(rejected,"invalid data accepted");
 }
});
