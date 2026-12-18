import {shadowPredictions} from "./predictive_shadow.ts";
import type {Row} from "./momentum.ts";
import type {Sample} from "./player_collection.ts";
const row:Row={game_id:1,matchup:"BOS @ NYK",score:70,period:4,clock:"8:00",home_score:100,away_score:98,reasons:[],critical:false};
const sample=(at:number,pts:number):Sample=>({game_id:1,observed_at:at,period:4,home_score:100,away_score:98,players:[{player_id:1,name:"Test Player",pts,reb:3,ast:2,stl:0,blk:0,fg3m:4}]});
function ok(v:unknown){if(!v)throw Error("shadow assertion failed");}
Deno.test("frozen policies, private output, persistence, stale and duplicate rejection",()=>{
 const a=sample(100,44),b=sample(110,46);
 const first=shadowPredictions([row],{"1":{current:b,previous:a}},{},110);
 ok(first.alerts.some(x=>x.policy==="persistent"&&x.target===50&&x.points===46));
 ok(row.score===70&&row.reasons.length===0);
 ok(shadowPredictions([row],{"1":{current:b,previous:a}},first.history,111).alerts.length===0);
 const c=sample(120,46);
 const next=shadowPredictions([row],{"1":{current:c,previous:b}},first.history,120);
 ok(next.alerts.some(x=>x.policy==="persistent"&&x.tier==="50-point game watch"));
 ok(shadowPredictions([row],{"1":{current:c,previous:b}},next.history,151).alerts.length===0);
 ok(shadowPredictions([{...row,home_score:101}],{"1":{current:b,previous:a}},{},110).alerts.length===0);
 ok(shadowPredictions([{...row,paused:true}],{"1":{current:b,previous:a}},{},110).alerts.length===0);
 ok(shadowPredictions([row],{"1":{current:sample(120,43),previous:b}},first.history,120).alerts.length===0);
});

import {runPredictiveShadow} from "./predictive_shadow_runner.ts";
Deno.test("runner disabled, atomic payload, rejected commit",async()=>{
 const players={"1":{current:sample(110,46),previous:sample(100,44)}};
 let calls:string[]=[];
 const disabled=await runPredictiveShadow([row],players,async(name)=>{calls.push(name);return {enabled:false};},()=>110);
 ok(disabled.status==="disabled"&&calls.length===1);
 calls=[];
 const result=await runPredictiveShadow([row],players,async(name,body)=>{
  calls.push(name);
  if(name==="hoop_predictive_shadow_context")return {enabled:true,revision:7,history:{}};
  const data=body as {p_revision:number;p_history:Record<string,Sample[]>;p_alerts:unknown[]};
  ok(data.p_revision===7&&data.p_history["1"].length===2&&data.p_alerts.length>0);
  return true;
 },()=>110);
 ok(result.status==="recorded"&&calls.length===2);
 let rejected=false;
 try{await runPredictiveShadow([row],players,async(name)=>name==="hoop_predictive_shadow_context"?{enabled:true,revision:7,history:{}}:false,()=>110);}catch{rejected=true;}
 ok(rejected);
});
