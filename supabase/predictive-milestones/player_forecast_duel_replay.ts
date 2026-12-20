import {playerDuel,highScoringDuel,competitiveDuel,type DuelInput} from "./player_forecast_duel.ts";
import {adaptPlayerBox,type PlayerObservation} from "./player_forecast_adapter.ts";
import type {replayPlayerForecasts} from "./player_forecast_replay.ts";
type Inputs=Parameters<typeof replayPlayerForecasts>;
const playerKey=(g:number,p:number)=>g+":"+p;
const pairKey=(g:number,a:number,b:number)=>g+":"+Math.min(a,b)+":"+Math.max(a,b);
export function replayDuels(archive:Inputs[0],snapshots:Inputs[1],finals:Inputs[2],strategy:"exceptional"|"30-point"|"competitive"="exceptional"){
 const dates=new Map(snapshots.map(s=>[s.as_of,s]));
 if(dates.size!==snapshots.length||snapshots.some(s=>s.through>=s.as_of))throw Error("Invalid point-in-time profiles");
 const gameDates=new Map<number,string>(),counts=new Map<string,number>(),history=new Map<string,PlayerObservation[]>(),outcomes=new Map<string,number>();
 const maximum=new Map<string,number>(),crossings=new Map<string,number>();
 const opportunities=new Map<string,{game_id:number;players:{player_id:number;target:number}[];first_eligible_at:number}>();
 const alerts=new Map<string,NonNullable<ReturnType<typeof playerDuel>>>();
 for(const a of archive){if(gameDates.has(a.game_id)&&gameDates.get(a.game_id)!==a.game_date)throw Error("Conflicting game date");gameDates.set(a.game_id,a.game_date);const k=a.game_id+":"+a.observed_at;counts.set(k,(counts.get(k)||0)+1);}
 for(const f of finals){const k=playerKey(f.game_id,f.player_id);if(f.certified_final!==true||gameDates.get(f.game_id)!==f.game_date||outcomes.has(k)||!Number.isSafeInteger(f.points)||f.points<0)throw Error("Invalid final");outcomes.set(k,f.points);}
 let invalid=0,observations=0;
 const lateScores=new Map<number,{at:number;margin:number}>();
 for(const a of archive.slice().sort((x,y)=>x.observed_at-y.observed_at||x.game_id-y.game_id)){
 const reset=()=>{for(const k of history.keys())if(k.startsWith(a.game_id+":"))history.delete(k);};
 if(counts.get(a.game_id+":"+a.observed_at)!==1){reset();invalid++;continue;}
 const rows=adaptPlayerBox(a.box,a.game_id,a.observed_at);
 if(!rows.length){reset();invalid++;continue;}
 const box=a.box as Record<string,unknown>,home=box.home_score,away=box.away_score;
 const margin=typeof home==="number"&&typeof away==="number"&&Number.isSafeInteger(home)&&Number.isSafeInteger(away)&&home>=0&&away>=0?Math.abs(home-away):null;
 if(rows[0].period>=4&&margin!==null)lateScores.set(a.game_id,{at:a.observed_at,margin});
 const profile=dates.get(a.game_date);if(!profile)continue;
 const inputs:DuelInput[]=[];
 const eligible:{player_id:number;team_id:number;target:number}[]=[];
 for(const s of rows){
 observations++;
 const k=playerKey(s.game_id,s.player_id),base=profile.players[String(s.player_id)];
 maximum.set(k,Math.max(maximum.get(k)||0,s.points));
 if(!base||!Number.isFinite(base.points_per_game)||base.points_per_game<20||!Number.isFinite(base.minutes_per_game)||base.minutes_per_game<10||base.minutes_per_game>48||!Number.isSafeInteger(base.games)||base.games<10)continue;
 const target=strategy!=="exceptional"?30:Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4));
 if(s.points>=target&&!crossings.has(k))crossings.set(k,s.at);
 let h=history.get(k)||[];const p=h.at(-1);
 if(p&&(s.at-p.at>120||s.points<p.points||s.minutes<p.minutes||s.team_id!==p.team_id||s.period<p.period||s.period-p.period>1))h=[];
 h=[...h,s].filter(x=>s.at-x.at<=480).slice(-128);history.set(k,h);
 inputs.push({history:h,baseline:base});
 if((strategy!=="competitive"?s.period<=3:s.period===3&&margin!==null&&margin<=8)&&s.minutes>=8&&base.minutes_per_game-s.minutes>=3&&h.length>=3&&h.some(x=>s.minutes-x.minutes>=2)&&s.points<target&&!crossings.has(k))eligible.push({player_id:s.player_id,team_id:s.team_id,target});
 }
 for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++){
 const x=eligible[i],y=eligible[j];if(x.team_id===y.team_id)continue;
 const k=pairKey(a.game_id,x.player_id,y.player_id);
 if(!opportunities.has(k))opportunities.set(k,{game_id:a.game_id,players:[x,y].map(({player_id,target})=>({player_id,target})).sort((x,y)=>x.player_id-y.player_id),first_eligible_at:a.observed_at});
 }
 const alert=strategy==="competitive"?competitiveDuel(inputs,a.observed_at,a.box):strategy==="30-point"?highScoringDuel(inputs,a.observed_at):playerDuel(inputs,a.observed_at);
 if(alert){const k=pairKey(alert.game_id,alert.players[0].player_id,alert.players[1].player_id);if(!alerts.has(k)&&alert.players.every(p=>!crossings.has(playerKey(alert.game_id,p.player_id))))alerts.set(k,alert);}
 }
 const valid=(g:number,p:number)=>{const k=playerKey(g,p),f=outcomes.get(k);return f!==undefined&&f>=(maximum.get(k)||0)?f:null;};
 const predictions=[...alerts.entries()].map(([key,a])=>{
 const players=a.players.map(p=>({...p,actual_points:valid(a.game_id,p.player_id)}));
 const status=players.some(p=>p.actual_points===null)||(strategy==="competitive"&&!lateScores.has(a.game_id))?"unresolved":players.every(p=>p.actual_points!>=p.target)&&(strategy!=="competitive"||lateScores.get(a.game_id)!.margin<=8)?"hit":"miss";
 return {...a,key,players,status};
 });
 const events=[...opportunities.entries()].flatMap(([key,o])=>{
 if(strategy==="competitive"&&(!lateScores.has(o.game_id)||lateScores.get(o.game_id)!.margin>8))return [];
 if(!o.players.every(p=>(valid(o.game_id,p.player_id)??-1)>=p.target))return [];
 const alert=alerts.get(key),times=o.players.map(p=>crossings.get(playerKey(o.game_id,p.player_id)));
 const detected=!!alert&&times.every(t=>t===undefined||alert.observed_at<t);
 const lead=detected&&times.every(t=>t!==undefined)?Math.min(...times as number[])-alert!.observed_at:null;
 return [{key,...o,detected,observed_wall_lead_seconds:lead}];
 });
 const resolved=predictions.filter(p=>p.status!=="unresolved"),hits=resolved.filter(p=>p.status==="hit").length,detected=events.filter(e=>e.detected).length,leads=events.flatMap(e=>e.observed_wall_lead_seconds===null?[]:[e.observed_wall_lead_seconds]);
 return {version:"player-duel-replay-v1",strategy,visibility:"private",promotion:"blocked",games:gameDates.size,observations,invalid,forecasts:predictions.length,resolved:resolved.length,hits,misses:resolved.length-hits,precision:resolved.length?hits/resolved.length:null,eligible_pairs:events.length,detected,recall:events.length?detected/events.length:null,lead_samples:leads.length,mean_observed_wall_lead_seconds:leads.length?leads.reduce((a,b)=>a+b,0)/leads.length:null,scope:strategy==="competitive"?"both certified players reach 30 and last archived fourth-quarter-or-later margin is at most 8; archived margin is not certified final margin":"first forecast per opposing player pair; both certified finals must reach individual targets; lead to first observed target crossing",predictions,events};
}
