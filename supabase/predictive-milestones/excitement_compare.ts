import {contextTrajectory} from "./excitement_context.ts";
import {excitementTrajectory,type ExcitementSample} from "./excitement_trajectory.ts";
import {challengerTrajectory,challengerModels} from "./excitement_challenger.ts";
type Forecast={game_id:number;observed_at:number;elapsed:number;horizon_seconds:number;model:string};
type Episode={forecast:Forecast;period:number;status:"pending"|"hit"|"miss"|"censored";lead_seconds:number|null};
export function compareTrajectories(input:ExcitementSample[]){
 const models=["trajectory-baseline-v1",...challengerModels,"trajectory-context-v1"];
 const episodes:Episode[]=[];
 const active=new Map<string,Episode>();
 const blockedUntil=new Map<string,number>();
 const histories=new Map<number,ExcitementSample[]>();
 const frequency=new Map<string,number>();
 const valid=(s:ExcitementSample)=>!!s&&Number.isSafeInteger(s.game_id)&&s.game_id>0&&Number.isFinite(s.at)&&Number.isFinite(s.elapsed)&&s.elapsed>=0&&s.elapsed<=4080&&Number.isFinite(s.rating)&&s.rating>=0&&s.rating<=100&&Number.isInteger(s.period)&&s.period>=1&&s.period<=8&&[s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)&&typeof s.paused==="boolean";
 const rows=input.filter(valid).sort((a,b)=>a.at-b.at||a.game_id-b.game_id);
 for(const s of rows){const key=s.game_id+":"+s.at;frequency.set(key,(frequency.get(key)||0)+1);}
 for(const s of rows){
 const key=s.game_id+":"+s.at;
 let h=histories.get(s.game_id)||[];
 const prev=h.at(-1);
 const broken=frequency.get(key)!>1||s.paused||!!(prev&&(s.at-prev.at>45||s.period!==prev.period||s.elapsed<prev.elapsed||s.home<prev.home||s.away<prev.away));
 for(const model of models){
 const k=s.game_id+":"+model,e=active.get(k);
 if(!e)continue;
 const target=e.forecast.elapsed+e.forecast.horizon_seconds;
 if(broken||!prev||s.period!==e.period)e.status="censored";
 else if(s.elapsed>target)e.status="miss";
 else if(s.elapsed>e.forecast.elapsed&&s.rating>=80){e.status="hit";e.lead_seconds=s.elapsed-e.forecast.elapsed;}
 else if(s.elapsed===target)e.status="miss";
 if(e.status!=="pending")active.delete(k);
 }
 if(broken){h=[];for(const m of models)blockedUntil.delete(s.game_id+":"+m);}
 if(frequency.get(key)!>1||s.paused){histories.delete(s.game_id);continue;}
 h=[...h,s].filter(x=>s.at-x.at<=300&&s.elapsed-x.elapsed<=180).slice(-128);
 histories.set(s.game_id,h);
 const candidates=[excitementTrajectory(h,s.at),...challengerModels.map(m=>challengerTrajectory(h,s.at,m)),contextTrajectory(h,s.at)];
 for(const f of candidates){
 if(!f)continue;
 const k=s.game_id+":"+f.model;
 if(active.has(k)||s.elapsed<=(blockedUntil.get(k)??-1))continue;
 const e:Episode={forecast:f,period:s.period,status:"pending",lead_seconds:null};
 active.set(k,e);blockedUntil.set(k,f.elapsed+f.horizon_seconds);episodes.push(e);
 }
 }
 return {observations:rows.length,invalid:input.length-rows.length,games:new Set(rows.map(s=>s.game_id)).size,models:models.map(model=>{
 const es=episodes.filter(e=>e.forecast.model===model),hits=es.filter(e=>e.status==="hit"),misses=es.filter(e=>e.status==="miss");
 return {model,episodes:es.length,games:new Set(es.map(e=>e.forecast.game_id)).size,hits:hits.length,misses:misses.length,censored:es.filter(e=>e.status==="censored").length,pending:es.filter(e=>e.status==="pending").length,precision:hits.length+misses.length?hits.length/(hits.length+misses.length):null,mean_lead_seconds:hits.length?hits.reduce((a,e)=>a+(e.lead_seconds??0),0)/hits.length:null};
 }),episodes};
}
