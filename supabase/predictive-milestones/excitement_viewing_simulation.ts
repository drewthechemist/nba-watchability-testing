import {predictiveViewingDecision} from "./excitement_prediction_rank.ts";
import type {PredictionSignal} from "./excitement_prediction_signals.ts";
import type {LiveViewingGame} from "./excitement_decision.ts";
export type ViewingFrame={at:number;games:LiveViewingGame[];signals:PredictionSignal[]};
const policies=["reactive","game_predictive","unified_predictive"] as const;
const gameKind=(s:PredictionSignal)=>["clutch_finish_watch","comeback_watch","rising_excitement"].includes(s.kind);
const fresh=(g:LiveViewingGame,at:number)=>Number.isSafeInteger(g.game_id)&&g.game_id>0&&Number.isFinite(g.rating)&&g.rating>=0&&g.rating<=100&&g.paused===false&&typeof g.critical==="boolean"&&Number.isFinite(g.observed_at)&&g.observed_at<=at&&at-g.observed_at<=30;
export function simulateViewing(frames:ViewingFrame[]){
 if(frames.some((f,i)=>!Number.isFinite(f.at)||i>0&&f.at<=frames[i-1].at||new Set(f.games.map(g=>g.game_id)).size!==f.games.length))throw Error("Invalid frame chronology or identity");
 const results=policies.map(policy=>{
 let watching:number|null=null,lastSwitch:number|null=null,lastAt:number|null=null,switches=0,starts=0,forced=0,covered=0,weighted=0,high=0,critical=0,missedCritical=0,available=0;
 const decisions:{at:number;game_id:number|null;reason:string}[]=[];
 for(let i=0;i<frames.length;i++){
 const f=frames[i],games=f.games.filter(g=>fresh(g,f.at)).sort((a,b)=>b.rating-a.rating||a.game_id-b.game_id);
 if(lastAt!==null&&f.at-lastAt>45){watching=null;lastSwitch=null;}
 const before:number|null=watching;
 const current:LiveViewingGame|undefined=games.find(g=>g.game_id===before),best=games[0];
 let reason="stay";
 if(!current){watching=best?.game_id??null;reason=before===null?"start":"availability_change";if(watching!==null){if(before===null)starts++;else forced++;lastSwitch=f.at;}}
 else if(!current.critical&&current.rating<90&&(lastSwitch===null||f.at-lastSwitch>=90)){
 if(policy==="reactive"){if(best&&best.game_id!==current.game_id&&best.rating>=current.rating+10){watching=best.game_id;reason="reactive_rating_advantage";}}
 else {const signals=policy==="game_predictive"?f.signals.filter(gameKind):f.signals;
 const d=predictiveViewingDecision(games,signals,watching,f.at);
 if(d?.action==="consider_switch"){watching=d.game_id;reason=d.reason;}
 // Use the same reactive fallback for both predictive strategies.
 else if(best&&best.game_id!==current.game_id&&best.rating>=current.rating+10){watching=best.game_id;reason="reactive_fallback";}
 }
 if(watching!==before){switches++;lastSwitch=f.at;}
 }
 if(watching!==before||i===0)decisions.push({at:f.at,game_id:watching,reason});
 const next=frames[i+1],dt=next?next.at-f.at:0;
 if(dt>0&&dt<=45&&games.length){
 // Matched wall-time intervals; left endpoint only, never use next frame to decide.
 available+=dt;
 const selected=games.find(g=>g.game_id===watching);
 if(selected){covered+=dt;weighted+=selected.rating*dt;if(selected.rating>=80)high+=dt;if(selected.critical)critical+=dt;}
 if(games.some(g=>g.critical)&&!selected?.critical)missedCritical+=dt;
 }
 lastAt=f.at;
 }
 return {policy,starts,forced_changes:forced,switches,available_seconds:available,covered_seconds:covered,mean_viewed_rating:covered?weighted/covered:null,high_intensity_seconds:high,critical_seconds:critical,missed_critical_seconds:missedCritical,decisions};
 });
 return {version:"viewing-simulation-v1",visibility:"private",promotion:"blocked",frames:frames.length,scope:"matched wall-time intervals up to 45 seconds; same current-game protections, reactive fallback and 90-second switch cooldown; observed ratings are a proxy for viewer enjoyment; no future information in decisions",results};
}
