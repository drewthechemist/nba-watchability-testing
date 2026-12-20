import {scoringAcceleration} from "./player_forecast_acceleration.ts";
import type {PlayerObservation} from "./player_forecast_adapter.ts";
const rows:PlayerObservation[]=[{at:100,minutes:12,points:12},{at:160,minutes:13,points:16},{at:220,minutes:14,points:20}].map(s=>({...s,game_id:1,player_id:3,team_id:8,period:2,assists:0,rebounds:0}));
const baseline={points_per_game:20,minutes_per_game:32,games:20};
Deno.test("individual scoring surge qualifies",()=>{const r=scoringAcceleration(rows,baseline,220);if(!r||r.recent_points!==8||r.projected_points<28||r.calibrated!==false)throw Error(JSON.stringify(r));});
Deno.test("same production is not extraordinary for a higher scoring benchmark",()=>{if(scoringAcceleration(rows,{...baseline,points_per_game:40},220))throw Error("individual context");});
Deno.test("stale, rollback, duplicate and mismatched observations rejected",()=>{if(scoringAcceleration(rows,baseline,266))throw Error("stale");for(const s of [{...rows[2],points:10},{...rows[2],at:160},{...rows[2],player_id:4}])if(scoringAcceleration([...rows.slice(0,2),s],baseline,220))throw Error("invalid");});
Deno.test("late regulation or insufficient benchmark exposure rejected",()=>{if(scoringAcceleration(rows.map(s=>({...s,period:4})),baseline,220)||scoringAcceleration(rows,{...baseline,games:9},220))throw Error("coverage");});
