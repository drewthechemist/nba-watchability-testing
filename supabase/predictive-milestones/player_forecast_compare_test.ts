import {comparePlayerForecasts} from "./player_forecast_compare.ts";
const date="2026-12-19";
const archive=Array.from({length:6},(_,i)=>({game_id:1,game_date:date,observed_at:100+i*60,box:{game_id:1,observed_at:100+i*60,period:2,players:[{player_id:3,team_id:8,pts:17+i,ast:0,reb:0,minutes_played:10+i}]}}));
const snapshots=[{as_of:date,through:"2026-12-18",players:{"3":{points_per_game:20,minutes_per_game:32,games:20}}}];
const finals=[{game_id:1,game_date:date,player_id:3,points:35,certified_final:true as const}];
Deno.test("sustained detects unique opportunities and combined deduplicates",()=>{const r=comparePlayerForecasts(archive,snapshots,finals);if(r.models.length!==3||r.overlap.challenger_only!==1||r.models[0].forecasts!==0||r.models[1].forecasts!==1||r.models[2].forecasts!==1||r.models[2].recall!==1||r.promotion!=="blocked")throw Error(JSON.stringify(r));});
Deno.test("overlap counts a shared player game once",()=>{const a=archive.map((x,i)=>({...x,box:{...x.box,players:[{...x.box.players[0],pts:12+i*4,minutes_played:12+i}]}}));const r=comparePlayerForecasts(a,snapshots,finals);if(r.overlap.both!==1||r.models[2].forecasts!==1||r.models[2].hits!==1)throw Error(JSON.stringify(r));});
Deno.test("empty certified outcomes do not imply accuracy",()=>{const r=comparePlayerForecasts(archive,snapshots,[]);if(r.models.some(m=>m.precision!==null||m.recall!==null))throw Error("unresolved");});
