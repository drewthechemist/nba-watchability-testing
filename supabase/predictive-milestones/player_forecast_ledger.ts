import {comparePlayerForecasts} from "./player_forecast_compare.ts";
type Inputs=Parameters<typeof comparePlayerForecasts>;
export function playerGameRecords(archive:Inputs[0],snapshots:Inputs[1],finals:Inputs[2]){
 const games=[...new Set(archive.map(a=>a.game_id))].sort((a,b)=>a-b);
 return games.flatMap(game_id=>{
 const rows=archive.filter(a=>a.game_id===game_id), outcomes=finals.filter(f=>f.game_id===game_id);
 if(!outcomes.length)return [];
 const date=rows[0].game_date;
 const result=comparePlayerForecasts(rows,snapshots,outcomes);
 const models=result.models.map(m=>({strategy:m.strategy,forecasts:m.forecasts,resolved:m.resolved,hits:m.hits,misses:m.misses,absolute_error_sum:(m.mean_absolute_error??0)*m.resolved,eligible:m.eligible_exceptional_performances,detected:m.detected,lead_samples:m.observed_crossing_lead_samples,lead_seconds_sum:(m.mean_observed_wall_lead_seconds??0)*m.observed_crossing_lead_samples}));
 return [{version:"player-game-ledger-v1",game_id,game_date:date,archive_count:rows.length,final_count:outcomes.length,models,visibility:"private",promotion:"blocked"}];
 });
}
export type GameRecord=ReturnType<typeof playerGameRecords>[number];
export function cumulativePlayerLeaderboard(records:GameRecord[]){
 const games=new Map<number,GameRecord>();
 for(const record of records){if(record.version!=="player-game-ledger-v1")throw Error("version");const prior=games.get(record.game_id);if(prior&&JSON.stringify(prior)!==JSON.stringify(record))throw Error("conflicting game record");games.set(record.game_id,record);}
 const rows=[...games.values()];
 return {version:"player-cumulative-leaderboard-v1",games:rows.length,visibility:"private",promotion:"blocked",models:["acceleration","sustained","combined"].map(strategy=>{
 const m=rows.flatMap(r=>r.models.filter(x=>x.strategy===strategy));
 const sum=(k:Exclude<keyof typeof m[number],"strategy">)=>m.reduce((n,x)=>n+x[k],0);
 const resolved=sum("resolved"),hits=sum("hits"),eligible=sum("eligible"),detected=sum("detected"),lead_samples=sum("lead_samples");
 return {strategy,forecasts:sum("forecasts"),resolved,hits,misses:sum("misses"),precision:resolved?hits/resolved:null,eligible,detected,recall:eligible?detected/eligible:null,mean_absolute_error:resolved?sum("absolute_error_sum")/resolved:null,mean_observed_wall_lead_seconds:lead_samples?sum("lead_seconds_sum")/lead_samples:null,lead_samples,resolved_games:m.filter(x=>x.resolved>0).length};
 })};
}
