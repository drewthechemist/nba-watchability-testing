import {replayMinutes,joinFinalMinutes} from "./player_forecast_minutes_replay.ts";
const date="2026-12-19";
const archive=[0,1,2,3].map((i)=>({game_id:1,game_date:date,observed_at:100+i*60,box:{game_id:1,observed_at:100+i*60,period:i<2?2:3,home_score:i<2?50:90,away_score:i<2?48:62,players:[{player_id:3,team_id:8,pts:10+i,ast:2,reb:3,minutes_played:14+i*3}]}}));
const snapshots=[{as_of:date,through:"2026-12-18",players:{"3":{points_per_game:20,minutes_per_game:32,games:20}}}];
const finals=[{game_id:1,game_date:date,player_id:3,minutes:28}];
Deno.test("one matched projection per player-quarter",()=>{const r=replayMinutes(archive,snapshots,finals);if(r.overall.forecasts!==2||r.overall.resolved!==2||r.second_quarter.resolved!==1||r.third_quarter_large_margin.resolved!==1)throw Error(JSON.stringify(r));});
Deno.test("missing or inconsistent final remains unresolved",()=>{for(const f of [[],[{...finals[0],minutes:10}]]){const r=replayMinutes(archive,snapshots,f);if(r.overall.resolved!==0||r.overall.adaptive_mae!==null||r.overall.historical_mae!==null)throw Error(JSON.stringify(r));}});
Deno.test("paired errors use actual final minutes",()=>{const r=replayMinutes(archive,snapshots,finals);for(const p of r.predictions){if(p.adaptive_error!==Math.abs(p.adaptive-28)||p.historical_error!==Math.abs(p.historical-28))throw Error(JSON.stringify(p));}});
Deno.test("final minutes parse clock format and require certified player identity",()=>{const r=joinFinalMinutes({rows:[{game:{id:1},player:{id:3},min:"28:30"},{game:{id:1},player:{id:4},min:30}]},[{game_id:1,game_date:date,player_id:3,points:20,certified_final:true}]);if(r.length!==1||r[0].minutes!==28.5)throw Error(JSON.stringify(r));});

Deno.test("exploratory hybrid uses historical Q2 and adaptive Q3",()=>{const r=replayMinutes(archive,snapshots,finals);if(r.predictions.some(p=>p.hybrid!==(p.period===3?p.adaptive:p.historical))||r.second_quarter.hybrid_mae!==r.second_quarter.historical_mae||r.third_quarter.hybrid_mae!==r.third_quarter.adaptive_mae||!r.hybrid_scope.includes("post-hoc"))throw Error(JSON.stringify(r));});
