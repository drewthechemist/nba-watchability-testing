import {replayPlayerForecasts} from "./player_forecast_replay.ts";
type Inputs=Parameters<typeof replayPlayerForecasts>;
export function comparePlayerForecasts(archive:Inputs[0],snapshots:Inputs[1],finals:Inputs[2]){
 const champion=replayPlayerForecasts(archive,snapshots,finals,"acceleration"),challenger=replayPlayerForecasts(archive,snapshots,finals,"sustained"),combined=replayPlayerForecasts(archive,snapshots,finals,"combined");
 const detected=(r:typeof champion)=>new Set(r.opportunities.filter(e=>e.detected).map(e=>e.key));
 const a=detected(champion),b=detected(challenger);
 if(champion.opportunities.map(e=>e.key).sort().join(",")!==challenger.opportunities.map(e=>e.key).sort().join(",")||champion.opportunities.map(e=>e.key).sort().join(",")!==combined.opportunities.map(e=>e.key).sort().join(","))throw Error("Inconsistent opportunity denominator");
 const summary=(r:typeof champion)=>({strategy:r.strategy,forecasts:r.forecasts,resolved:r.resolved,hits:r.hits,misses:r.misses,precision:r.precision,mean_absolute_error:r.mean_absolute_error,...r.opportunity_metrics});
 return {version:"player-forecast-comparison-v1",visibility:"private",promotion:"blocked",models:[summary(champion),summary(challenger),summary(combined)],overlap:{both:[...a].filter(k=>b.has(k)).length,champion_only:[...a].filter(k=>!b.has(k)).length,challenger_only:[...b].filter(k=>!a.has(k)).length},reports:{champion,challenger,combined}};
}
