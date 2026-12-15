import {collectPlayerStats,type History} from "./player_collection.ts";
import {mergeAchievements} from "./merge_achievements.ts";
import {achievements as legacy} from "./legacy_achievements.ts";
import type {Row} from "./momentum.ts";
const identity={id:1,date:"2026-12-15",home_team:{id:2},visitor_team:{id:3},period:3,home_team_score:65,visitor_team_score:62};
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:[],critical:false};
function player(id:number,pts:number){return {player:{id,first_name:"Player",last_name:String(id)},pts,reb:0,ast:0,stl:0,blk:0,fg3m:0}}
function fixture(pts:number){return {data:[{...identity,status_state:"in_progress",home_team:{id:2,players:[player(1,pts),player(2,65-pts)]},visitor_team:{id:3,players:[player(3,30),player(4,32)]}}]}}
function check(v:boolean,label:string){if(!v)throw Error(label)}
async function collect(history:History,t:number,pts:number,admitted=true){let calls=0;const r=await collectPlayerStats([identity],history,{admit:async()=>admitted,fetchBoxes:async()=>{calls++;return fixture(pts)},now:()=>t});check(calls===(admitted?1:0),"provider calls");return r;}
Deno.test("reuse collected history and maintain a qualifying watch",async()=>{
 let h:History={};
 for(const [t,p] of [[10,30],[20,34],[30,34]]){const r=await collect(h,t,p);check(r.status==="ok","collection");h=r.history}
 check(h["1"].recent?.length===1,"history");
 const x=mergeAchievements([row],h,30,true)[0];check(x.reasons.some(r=>r.includes("50-point game watch")),"persistent watch");
});
Deno.test("default merge reproduces deployed legacy evaluator",async()=>{
 let h=(await collect({},10,30)).history;h=(await collect(h,20,34)).history;
 check(JSON.stringify(mergeAchievements([row],h,20))===JSON.stringify([legacy(row,h["1"].current,h["1"].previous,20)]),"legacy default");
});
Deno.test("history stays bounded and expires",async()=>{
 let h:History={};for(let t=10;t<=210;t+=10)h=(await collect(h,t,34)).history;
 check(h["1"].recent!.length<=18&&h["1"].recent!.every(s=>210-s.observed_at<=90),"bound");
});
Deno.test("budget denial makes no upstream request",async()=>{
 const h=(await collect({},10,34)).history;const r=await collect(h,20,34,false);check(r.status==="budget denied","denial");
});
Deno.test("mismatched score cannot affect live ranking",async()=>{
 const h=(await collect({},10,34)).history;const mismatch={...row,home_score:66};
 check(JSON.stringify(mergeAchievements([mismatch],h,10,true))===JSON.stringify([mismatch]),"score match");
});
Deno.test("stale history cannot affect live ranking",async()=>{
 const h=(await collect({},10,34)).history;check(mergeAchievements([row],h,41,true)[0].score===54,"freshness");
});
