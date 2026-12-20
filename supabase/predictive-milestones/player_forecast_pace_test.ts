import {replayPlayerForecasts} from "./player_forecast_replay.ts";
const date="2026-12-19";
const archive=[12,16,20].map((pts,i)=>({game_id:1,game_date:date,observed_at:100+i*60,box:{game_id:1,observed_at:100+i*60,period:2,players:[{player_id:3,team_id:8,pts,ast:0,reb:0,minutes_played:12+i}]}}));
const snapshots=[{as_of:date,through:"2026-12-18",players:{"3":{points_per_game:20,minutes_per_game:32,games:20}}}];
Deno.test("paired pace comparison uses same observation and expected minutes",()=>{const r=replayPlayerForecasts(archive,snapshots,[{game_id:1,game_date:date,player_id:3,points:35,certified_final:true}]);if(r.resolved!==1||r.predictions[0].pace_projection!==45.7||Math.abs(r.pace_mean_absolute_error!-10.7)>1e-8||r.mean_absolute_error===null)throw Error(JSON.stringify(r));});
Deno.test("uncertified final cannot contribute pace error",()=>{const r=replayPlayerForecasts(archive,snapshots,[]);if(r.pace_mean_absolute_error!==null||r.mean_absolute_error!==null)throw Error("unresolved");});
