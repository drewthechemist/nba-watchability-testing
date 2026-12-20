import {adaptPlayerBox,type PlayerObservation} from "./player_forecast_adapter.ts";
import {scoringAcceleration,type ScoringBaseline} from "./player_forecast_acceleration.ts";
import {sustainedScoring} from "./player_forecast_sustained.ts";
type Snapshot={as_of:string;through:string;players:Record<string,ScoringBaseline>};
type Archive={game_id:number;game_date:string;observed_at:number;box:unknown};
type Final={game_id:number;game_date:string;player_id:number;points:number;certified_final:true};
const key=(g:number,p:number)=>g+":"+p;
const dateOK=(s:string)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function replayPlayerForecasts(archive:Archive[],snapshots:Snapshot[],finals:Final[],strategy:"acceleration"|"sustained"|"combined"="acceleration"){
 const dates=new Map<string,Snapshot>(),gameDates=new Map<number,string>(),seen=new Set<string>(),duplicates=new Set<string>(),history=new Map<string,PlayerObservation[]>();
 for(const s of snapshots){if(!dateOK(s.as_of)||!dateOK(s.through)||s.through>=s.as_of||dates.has(s.as_of))throw Error("Invalid snapshot");dates.set(s.as_of,s);}
 for(const a of archive){if(!dateOK(a.game_date)||!Number.isSafeInteger(a.game_id)||a.game_id<=0||!Number.isFinite(a.observed_at)||a.observed_at<=0)throw Error("Invalid archive");if(gameDates.has(a.game_id)&&gameDates.get(a.game_id)!==a.game_date)throw Error("Inconsistent game date");gameDates.set(a.game_id,a.game_date);const k=a.game_id+":"+a.observed_at;if(seen.has(k))duplicates.add(k);seen.add(k);}
 const outcomes=new Map<string,Final>();
 for(const f of finals){const k=key(f.game_id,f.player_id);if(f.certified_final!==true||!Number.isSafeInteger(f.points)||f.points<0||!Number.isSafeInteger(f.player_id)||f.player_id<=0||gameDates.get(f.game_id)!==f.game_date||outcomes.has(k))throw Error("Invalid certified final");outcomes.set(k,f);}
 const forecasts=new Map<string,{prediction:NonNullable<ReturnType<typeof scoringAcceleration>|ReturnType<typeof sustainedScoring>>;target:number;pace_projection:number}>();
 const opportunities=new Map<string,{target:number;first_eligible_at:number;crossed_at:number|null;max_points:number}>();
 let observations=0,uncovered=0,invalid=0;
 for(const a of archive.slice().sort((x,y)=>x.observed_at-y.observed_at||x.game_id-y.game_id)){
 const reset=()=>{for(const k of history.keys())if(k.startsWith(a.game_id+":"))history.delete(k);};
 if(duplicates.has(a.game_id+":"+a.observed_at)){reset();invalid++;continue;}
 const rows=adaptPlayerBox(a.box,a.game_id,a.observed_at);
 if(!rows.length){reset();invalid++;continue;}
 for(const s of rows){
 observations++;
 const base=dates.get(a.game_date)?.players[String(s.player_id)],k=key(s.game_id,s.player_id);
 if(!base){uncovered++;continue;}
 let h=history.get(k)||[];const p=h.at(-1);
 if(p&&(s.at-p.at>120||s.points<p.points||s.minutes<p.minutes||s.team_id!==p.team_id||s.period<p.period||s.period-p.period>1))h=[];
 h=[...h,s].filter(x=>s.at-x.at<=480).slice(-128);history.set(k,h);
 const target=Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4));
 let opp=opportunities.get(k);
 if(!opp&&base.games>=10&&base.points_per_game>=5&&base.minutes_per_game>=10&&base.minutes_per_game<=48&&s.period<=3&&s.minutes>=8&&base.minutes_per_game-s.minutes>=3&&h.length>=3&&h.some(x=>s.minutes-x.minutes>=2)&&s.points<target){opp={target,first_eligible_at:s.at,crossed_at:null,max_points:s.points};opportunities.set(k,opp);}
 if(opp){opp.max_points=Math.max(opp.max_points,s.points);if(opp.crossed_at===null&&s.points>=opp.target)opp.crossed_at=s.at;}
 if(forecasts.has(k))continue;
 const pred=strategy==="sustained"?sustainedScoring(h,base,s.at):strategy==="combined"?(scoringAcceleration(h,base,s.at)||sustainedScoring(h,base,s.at)):scoringAcceleration(h,base,s.at);
 if(pred)forecasts.set(k,{prediction:pred,pace_projection:Math.round(s.points/s.minutes*Math.max(s.minutes,base.minutes_per_game)*10)/10,target:Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4))});
 }
 }
 const predictions=[...forecasts.entries()].map(([k,f])=>{const final=outcomes.get(k);const valid=final&&final.points>=f.prediction.points;return {...f,actual_points:valid?final.points:null,status:!valid?"unresolved":final.points>=f.target?"hit":"miss",absolute_error:valid?Math.abs(f.prediction.projected_points-final.points):null,pace_absolute_error:valid?Math.abs(f.pace_projection-final.points):null};});
 const resolved=predictions.filter(p=>p.status!=="unresolved"),hits=resolved.filter(p=>p.status==="hit").length;
 const events=[...opportunities.entries()].filter(([k,o])=>{const f=outcomes.get(k);return f&&f.points>=o.target&&f.points>=o.max_points;}).map(([k,o])=>{const f=forecasts.get(k);const detected=!!f&&f.prediction.points<o.target&&(o.crossed_at===null||f.prediction.observed_at<o.crossed_at);return {key:k,...o,detected,observed_wall_lead_seconds:detected&&o.crossed_at!==null?o.crossed_at-f!.prediction.observed_at:null};});
 const detected=events.filter(e=>e.detected).length,leads=events.flatMap(e=>e.observed_wall_lead_seconds===null?[]:[e.observed_wall_lead_seconds]);
 return {version:"player-scoring-replay-v2",strategy,opportunity_metrics:{eligible_exceptional_performances:events.length,detected,missed:events.length-detected,recall:events.length?detected/events.length:null,observed_crossing_lead_samples:leads.length,mean_observed_wall_lead_seconds:leads.length?leads.reduce((a,b)=>a+b,0)/leads.length:null,scope:"certified exceptional finals with observed pre-target early-game eligibility; lead is wall time to first observed crossing, not exact game-clock time"},opportunities:events,observations,uncovered,invalid,forecasts:predictions.length,resolved:resolved.length,hits,misses:resolved.length-hits,precision:resolved.length?hits/resolved.length:null,mean_absolute_error:resolved.length?resolved.reduce((s,p)=>s+p.absolute_error!,0)/resolved.length:null,pace_mean_absolute_error:resolved.length?resolved.reduce((s,p)=>s+p.pace_absolute_error!,0)/resolved.length:null,comparison_scope:"paired projection error at identical first-alert observations; not independent alert precision",predictions};
}
