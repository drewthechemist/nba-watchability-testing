import {heatReplay} from "./excitement_heat_replay.ts";
import {watchReport} from "./excitement_watch_value.ts";
import {recall} from "./excitement_moment_recall.ts";
import {watchContext} from "./excitement_watch_context.ts";
import {auditTargets} from "./excitement_target_audit.ts";
import {diagnoseClockAlignment} from "./excitement_clock_alignment.ts";
import {replayUrgency} from "./excitement_player_urgency_replay.ts";
import {simulateContinuousViewing} from "./excitement_viewing_continuity.ts";
import {diagnoseViewing} from "./excitement_viewing_diagnostics.ts";
import {buildAllAroundCache} from "./player_forecast_all_around_cache.ts";
import {joinFinals} from "./player_forecast_final_join.ts";
import {buildViewingFrames} from "./excitement_viewing_frames.ts";
import {simulateViewing} from "./excitement_viewing_simulation.ts";
const [cachePath,playerPath,gamePath,outPath]=Deno.args;
if(!cachePath||!playerPath||!gamePath||!outPath)throw Error("Expected cache, player archive, game archive, output");
const cache=JSON.parse(await Deno.readTextFile(cachePath)),p=JSON.parse(await Deno.readTextFile(playerPath)),g=JSON.parse(await Deno.readTextFile(gamePath));
if(p.version!=="player-backtest-input-v1"||g.version!=="viewing-game-input-v1"||!Array.isArray(g.archive)||!Array.isArray(p.archive))throw Error("Invalid input envelope");
const ids=[...new Set<number>(p.certified_game_ids)],joined=joinFinals(cache,ids,ids);
if(joined.excluded.length||Object.keys(joined.dates).length!==ids.length)throw Error("Missing certified games");
const all=buildAllAroundCache(cache,[...new Set(Object.values(joined.dates))],ids,ids);
const playerRows=p.archive.map((a:{game_id:number;observed_at:number;box:unknown})=>({...a,game_date:joined.dates[String(a.game_id)]}));
let invalid=0;
const gameRows=g.archive.flatMap((a:any)=>{
 const r=a.ranking,at=Date.parse(a.observed_at)/1000;
 if(!r||!ids.includes(a.game_id)||r.game_id!==a.game_id||!Number.isFinite(at)||typeof r.clock!=="string"||!Number.isInteger(r.period)||r.period<1||r.period>8||typeof r.critical!=="boolean"||typeof r.paused!=="boolean"){invalid++;return [];}
 const m=r.clock.trim().match(/^(?:Q([1-4])\s+)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/);
 if(!m||(m[1]&&Number(m[1])!==r.period)||Number(m[3])>=60){invalid++;return [];}
 const left=Number(m[2])*60+Number(m[3]),length=r.period<=4?720:300;
 if(left<0||left>length){invalid++;return [];}
 return [{game_id:a.game_id,at,elapsed:r.period<=4?r.period*720-left:2880+(r.period-4)*300-left,rating:r.score,home:r.home_score,away:r.away_score,period:r.period,paused:r.paused||left===0,critical:r.critical}];
});
if(new Set(gameRows.map((r:{game_id:number})=>r.game_id)).size!==ids.length)throw Error("Missing game observations");
console.log(JSON.stringify({heat_replay:heatReplay(gameRows,playerRows)}));
const aligned=buildViewingFrames(gameRows,playerRows,all.snapshots);
const endpoints=replayUrgency(gameRows,playerRows,all.snapshots,"embedded_preferred",true);
const result={endpoint_sensitivity:endpoints.overall,...simulateViewing(aligned.frames),continuity:simulateContinuousViewing(aligned.frames),diagnostics:diagnoseViewing(aligned.frames),clock_alignment:diagnoseClockAlignment(gameRows,playerRows),urgency:replayUrgency(gameRows,playerRows,all.snapshots),embedded_urgency:replayUrgency(gameRows,playerRows,all.snapshots,"embedded_preferred"),coverage:aligned.coverage,archive_games:ids.length,game_archive_invalid:invalid,signal_counts:aligned.frames.flatMap(f=>f.signals).reduce((a,s)=>{a[s.kind]=(a[s.kind]||0)+1;return a;},{} as Record<string,number>)};
const moments=recall(all.finals,all.snapshots,result.embedded_urgency.predictions,playerRows);
const value=watchReport(aligned.frames,moments.watches);
console.log(JSON.stringify({viewing_value:value.summary}));
const {events,watches,...coverageReport}=moments;
console.log(JSON.stringify({moment_recall:coverageReport}));
const context=watchContext(aligned.frames,result.embedded_urgency.predictions);
console.log(JSON.stringify({watch_counts:Object.fromEntries(Object.entries(context.groups).map(([k,v])=>[k,v.count]))}));
const audit=auditTargets(result.embedded_urgency.predictions,cache.rows,joined.dates);
const {results:details,...summary}=audit;
console.log(JSON.stringify({target_audit:summary}));
await Deno.writeTextFile(outPath,JSON.stringify({...result,value,moments,watch_context:context,target_audit:audit,endpoint_predictions:endpoints.predictions},null,2));
const {predictions:urgencyPredictions,...urgencySummary}=result.urgency;const {predictions:embeddedPredictions,...embeddedSummary}=result.embedded_urgency;console.log(JSON.stringify({...result,embedded_urgency:embeddedSummary,urgency:urgencySummary,continuity:{...result.continuity,results:result.continuity.results.map(({decisions,...metrics})=>metrics)},results:result.results.map(({decisions,...metrics})=>metrics)}));
