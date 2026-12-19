import {evaluateTrajectory} from "./excitement_trajectory_evaluation.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=[60,67,74].map((rating,i)=>({game_id:1,at:100+i*35,elapsed:2400+i*35,rating,home:100+i*2,away:88+i*6,period:4,paused:false}));
const add=(i:number,rating:number):ExcitementSample=>({...rows[2],at:170+i*30,elapsed:2470+i*30,rating,home:104+i*2,away:100+i*2});
Deno.test("successful forecast earns one hit and chronological lead",()=>{const r=evaluateTrajectory([...rows,add(1,82)]);if(r.alerts!==1||r.hits!==1||r.precision!==1||r.meanLeadSeconds!==30||r.observedCrossingRecall!==1)throw Error(JSON.stringify(r));});
Deno.test("observed horizon without crossing counts as miss",()=>{const r=evaluateTrajectory([...rows,...Array.from({length:6},(_,i)=>add(i+1,60))]);if(r.misses!==1||r.hits!==0||r.precision!==0)throw Error(JSON.stringify(r));});
Deno.test("truncated or interrupted history censors outcome",()=>{for(const data of [rows,[...rows,{...add(1,82),at:300}]]){const r=evaluateTrajectory(data);if(r.censored!==1||r.misses!==0||r.precision!==null)throw Error(JSON.stringify(r));}});
Deno.test("unpredicted crossing contributes to recall denominator",()=>{const r=evaluateTrajectory([rows[0],{...rows[1],rating:81}]);if(r.crossings!==1||r.coveredCrossings!==0||r.observedCrossingRecall!==0)throw Error(JSON.stringify(r));});
