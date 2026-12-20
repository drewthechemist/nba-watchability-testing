import {adaptPlayerBox,type PlayerObservation} from "./player_forecast_adapter.ts";
import {tripleDoubleForecast} from "./player_forecast_triple_double.ts";
import type {buildAllAroundCache} from "./player_forecast_all_around_cache.ts";
import type {replayPlayerForecasts} from "./player_forecast_replay.ts";
type Cache=ReturnType<typeof buildAllAroundCache>;
type Archive=Parameters<typeof replayPlayerForecasts>[0];
const key=(g:number,p:number)=>g+":"+p;
const achieved=(s:{points:number;rebounds:number;assists:number},t:number)=>s.points>=t&&s.rebounds>=10&&s.assists>=10;
export function replayTripleDoubles(archive:Archive,snapshots:Cache["snapshots"],finals:Cache["finals"],target:10|25=10){
 const profiles=new Map(snapshots.map(s=>[s.as_of,s]));
 if(profiles.size!==snapshots.length||snapshots.some(s=>s.through>=s.as_of))throw Error("Invalid profile chronology");
 const games=new Map<number,string>(),counts=new Map<string,number>(),history=new Map<string,PlayerObservation[]>();
 const outcomes=new Map<string,Cache["finals"][number]>();
 const maximum=new Map<string,{points:number;rebounds:number;assists:number}>();
 const crossings=new Map<string,number>(),eligible=new Map<string,number>();
 const alerts=new Map<string,NonNullable<ReturnType<typeof tripleDoubleForecast>>>();
 for(const a of archive){if(games.has(a.game_id)&&games.get(a.game_id)!==a.game_date)throw Error("Conflicting date");games.set(a.game_id,a.game_date);const k=a.game_id+":"+a.observed_at;counts.set(k,(counts.get(k)||0)+1);}
 for(const f of finals){const k=key(f.game_id,f.player_id);if(f.certified_final!==true||games.get(f.game_id)!==f.game_date||outcomes.has(k)||![f.points,f.rebounds,f.assists].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error("Invalid final");outcomes.set(k,f);}
 let observations=0,uncovered=0,invalid=0;
 for(const a of archive.slice().sort((x,y)=>x.observed_at-y.observed_at||x.game_id-y.game_id)){
 const reset=()=>{for(const k of history.keys())if(k.startsWith(a.game_id+":"))history.delete(k);};
 if(counts.get(a.game_id+":"+a.observed_at)!==1){reset();invalid++;continue;}
 const rows=adaptPlayerBox(a.box,a.game_id,a.observed_at);
 if(!rows.length){reset();invalid++;continue;}
 for(const s of rows){
 observations++;
 const k=key(s.game_id,s.player_id),m=maximum.get(k);
 maximum.set(k,{points:Math.max(m?.points??0,s.points),rebounds:Math.max(m?.rebounds??0,s.rebounds),assists:Math.max(m?.assists??0,s.assists)});
 if(achieved(s,target)&&!crossings.has(k))crossings.set(k,s.at);
 const b=profiles.get(a.game_date)?.players[String(s.player_id)];
 if(!b){uncovered++;continue;}
 let h=history.get(k)||[];const p=h.at(-1);
 if(p&&(s.at-p.at>120||s.points<p.points||s.rebounds<p.rebounds||s.assists<p.assists||s.minutes<p.minutes||s.team_id!==p.team_id||s.period<p.period||s.period-p.period>1))h=[];
 h=[...h,s].filter(x=>s.at-x.at<=480).slice(-128);history.set(k,h);
 if(crossings.has(k))continue;
 if(b.games>=10&&b.minutes_per_game>=10&&b.minutes_per_game<=48&&s.period<=3&&s.minutes>=12&&b.minutes_per_game-s.minutes>=3&&h.length>=3&&s.minutes-h[0].minutes>=2&&!eligible.has(k))eligible.set(k,s.at);
 if(!alerts.has(k)){const pred=tripleDoubleForecast(h,b,s.at,target);if(pred)alerts.set(k,pred);}
 }
 }
 const valid=(k:string)=>{const f=outcomes.get(k),m=maximum.get(k);return f&&m&&f.points>=m.points&&f.rebounds>=m.rebounds&&f.assists>=m.assists?f:null;};
 const predictions=[...alerts.entries()].map(([key,p])=>{const f=valid(key);return {...p,key,final:f,status:!f?"unresolved":achieved(f,target)?"hit":"miss"};});
 const events=[...eligible.entries()].flatMap(([key,at])=>{const f=valid(key);if(!f||!achieved(f,target))return [];const p=alerts.get(key),cross=crossings.get(key),detected=!!p&&(cross===undefined||p.observed_at<cross);return [{key,first_eligible_at:at,detected,observed_wall_lead_seconds:detected&&cross!==undefined?cross-p!.observed_at:null}];});
 const resolved=predictions.filter(p=>p.status!=="unresolved"),hits=resolved.filter(p=>p.status==="hit").length,detected=events.filter(e=>e.detected).length,leads=events.flatMap(e=>e.observed_wall_lead_seconds===null?[]:[e.observed_wall_lead_seconds]);
 return {version:"player-triple-double-replay-v1",points_target:target,visibility:"private",promotion:"blocked",games:games.size,observations,uncovered,invalid,forecasts:predictions.length,resolved:resolved.length,hits,misses:resolved.length-hits,precision:resolved.length?hits/resolved.length:null,eligible_events:events.length,detected,recall:events.length?detected/events.length:null,lead_samples:leads.length,mean_observed_wall_lead_seconds:leads.length?leads.reduce((a,b)=>a+b,0)/leads.length:null,scope:"points, rebounds and assists triple-double; first pre-completion forecast per player-game; certified finals; wall time to first observed completion",predictions,events};
}
