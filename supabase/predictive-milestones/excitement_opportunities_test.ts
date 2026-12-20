import {evaluateOpportunities} from "./excitement_opportunities.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=[60,60,60,60,64,69,75,82].map((rating,i)=>({game_id:1,at:100+i*30,elapsed:1000+i*30,rating,home:50+i*2,away:45+i*2,period:2,paused:false}));
Deno.test("eligible threshold crossing detected by all models",()=>{const r=evaluateOpportunities(rows);if(r.eligible_crossings!==1||r.models.some(m=>m.detected!==1||m.missed!==0||m.observed_recall!==1))throw Error(JSON.stringify(r));});
Deno.test("short lookback is excluded",()=>{const r=evaluateOpportunities(rows.slice(4));if(r.observed_crossings!==1||r.eligible_crossings!==0||r.models.some(m=>m.observed_recall!==null))throw Error(JSON.stringify(r));});
Deno.test("abrupt crossing without prior warning counts as missed",()=>{const r=evaluateOpportunities(rows.map((s,i)=>({...s,rating:i===7?85:60})));if(r.eligible_crossings!==1||r.models.some(m=>m.missed!==1||m.observed_recall!==0))throw Error(JSON.stringify(r));});
Deno.test("discontinuous feed cannot certify full lookback",()=>{const r=evaluateOpportunities(rows.map((s,i)=>({...s,at:s.at+(i>=4?90:0)})));if(r.eligible_crossings!==0)throw Error(JSON.stringify(r));});
Deno.test("empty archive has undefined recall",()=>{const r=evaluateOpportunities([]);if(r.observed_crossings!==0||r.models.some(m=>m.observed_recall!==null))throw Error(JSON.stringify(r));});
