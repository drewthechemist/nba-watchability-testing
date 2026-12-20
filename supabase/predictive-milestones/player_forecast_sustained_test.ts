import {sustainedScoring} from "./player_forecast_sustained.ts";
import {scoringAcceleration} from "./player_forecast_acceleration.ts";
const base={points_per_game:20,minutes_per_game:32,games:20};
const rows=[17,18,19,20,21,22].map((points,i)=>({game_id:1,player_id:3,team_id:8,at:100+i*60,period:2,points,minutes:10+i,assists:0,rebounds:0}));
Deno.test("steady scorer qualifies without scoring explosion",()=>{const r=sustainedScoring(rows,base,400);if(!r||r.projected_points<28||scoringAcceleration(rows,base,400)!==null)throw Error(JSON.stringify(r));});
Deno.test("no post-target or stale forecast",()=>{if(sustainedScoring(rows,base,500)||sustainedScoring([...rows.slice(0,-1),{...rows[5],points:28}],base,400))throw Error("late");});
Deno.test("reject discontinuous or inconsistent observations",()=>{if(sustainedScoring([...rows.slice(0,-1),{...rows[5],at:900}],base,900)||sustainedScoring([...rows.slice(0,-1),{...rows[5],points:10}],base,400))throw Error("continuity");});
Deno.test("reject insufficient baseline and fourth quarter",()=>{if(sustainedScoring(rows,{...base,games:9},400)||sustainedScoring(rows.map(x=>({...x,period:4})),base,400))throw Error("eligibility");});
