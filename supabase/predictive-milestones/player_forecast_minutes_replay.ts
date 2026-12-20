import {adaptiveMinutes} from "./player_forecast_minutes.ts";
import {adaptPlayerBox} from "./player_forecast_adapter.ts";
import type {replayPlayerForecasts} from "./player_forecast_replay.ts";
type Inputs=Parameters<typeof replayPlayerForecasts>;
type FinalMinutes={game_id:number;game_date:string;player_id:number;minutes:number};
export function replayMinutes(archive:Inputs[0],snapshots:Inputs[1],finals:FinalMinutes[]){
 const key=(g:number,p:number)=>g+":"+p;
 const profiles=new Map(snapshots.map(s=>[s.as_of,s]));
 if(profiles.size!==snapshots.length||snapshots.some(s=>s.through>=s.as_of))throw Error("Invalid profile chronology");
 const games=new Map<number,string>(),counts=new Map<string,number>(),maximum=new Map<string,number>(),outcomes=new Map<string,number>();
 const predictions=new Map<string,{game_id:number;player_id:number;period:number;observed_at:number;minutes:number;adaptive:number;historical:number;margin:number}>();
 for(const a of archive){if(games.has(a.game_id)&&games.get(a.game_id)!==a.game_date)throw Error("Conflicting date");games.set(a.game_id,a.game_date);const k=a.game_id+":"+a.observed_at;counts.set(k,(counts.get(k)||0)+1);}
 for(const f of finals){const k=key(f.game_id,f.player_id);if(games.get(f.game_id)!==f.game_date||outcomes.has(k)||!Number.isFinite(f.minutes)||f.minutes<0||f.minutes>70)throw Error("Invalid final minutes");outcomes.set(k,f.minutes);}
 for(const a of archive.slice().sort((x,y)=>x.observed_at-y.observed_at||x.game_id-y.game_id)){
 if(counts.get(a.game_id+":"+a.observed_at)!==1)continue;
 for(const s of adaptPlayerBox(a.box,a.game_id,a.observed_at)){
 const k=key(s.game_id,s.player_id),q=k+":"+s.period;
 maximum.set(k,Math.max(maximum.get(k)||0,s.minutes));
 if(predictions.has(q))continue;
 const b=profiles.get(a.game_date)?.players[String(s.player_id)];if(!b)continue;
 const p=adaptiveMinutes(s,b,a.box);if(!p)continue;
 predictions.set(q,{game_id:s.game_id,player_id:s.player_id,period:s.period,observed_at:s.at,minutes:s.minutes,adaptive:p.projected_minutes,historical:p.historical_projected_minutes,margin:p.margin});
 }
 }
 const paired=[...predictions.values()].map(p=>{const k=key(p.game_id,p.player_id),f=outcomes.get(k);const valid=f!==undefined&&f+0.02>=(maximum.get(k)||0);return {...p,final_minutes:valid?f:null,adaptive_error:valid?Math.abs(p.adaptive-f!):null,hybrid:p.period===3?p.adaptive:p.historical,hybrid_error:valid?Math.abs((p.period===3?p.adaptive:p.historical)-f!):null,historical_error:valid?Math.abs(p.historical-f!):null};});
 const summarize=(rows:typeof paired)=>{const valid=rows.filter(p=>p.final_minutes!==null),n=valid.length;const adaptive=n?valid.reduce((s,p)=>s+p.adaptive_error!,0)/n:null,historical=n?valid.reduce((s,p)=>s+p.historical_error!,0)/n:null;const hybrid=n?valid.reduce((s,p)=>s+p.hybrid_error!,0)/n:null;return {forecasts:rows.length,resolved:n,adaptive_mae:adaptive,historical_mae:historical,hybrid_mae:hybrid,hybrid_relative_error_reduction:hybrid!==null&&historical!==null&&historical>0?1-hybrid/historical:null,relative_error_reduction:adaptive!==null&&historical!==null&&historical>0?1-adaptive/historical:null};};
 return {version:"player-minutes-replay-v2",hybrid_scope:"exploratory post-hoc strategy: historical in Q2, adaptive in Q3; development sample is not independent validation",visibility:"private",promotion:"blocked",games:games.size,scope:"first qualifying observation per player-game-quarter; final minutes include overtime; quarter midpoint is elapsed-time proxy",overall:summarize(paired),second_quarter:summarize(paired.filter(p=>p.period===2)),third_quarter:summarize(paired.filter(p=>p.period===3)),third_quarter_large_margin:summarize(paired.filter(p=>p.period===3&&p.margin>=18)),predictions:paired};
}
export function joinFinalMinutes(cache:{rows:{game:{id:number};player:{id:number};min:unknown}[]},certified:Inputs[2]){
 const index=new Map(cache.rows.map(r=>[keyFor(r.game.id,r.player.id),r.min]));
 return certified.flatMap(f=>{const v=index.get(keyFor(f.game_id,f.player_id));let m=NaN;if(typeof v==="number")m=v;else if(typeof v==="string"){const t=v.match(/^(\d+):(\d{2})$/);if(t&&+t[2]<60)m=+t[1]+ +t[2]/60;else if(/^\d+(?:\.\d+)?$/.test(v))m=+v;}return Number.isFinite(m)&&m>=0&&m<=70?[{game_id:f.game_id,game_date:f.game_date,player_id:f.player_id,minutes:m}]:[];});
}
function keyFor(g:number,p:number){return g+":"+p;}
