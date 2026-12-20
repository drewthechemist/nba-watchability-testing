import {excitementTrajectoryDiagnostic,type ExcitementSample} from "./excitement_trajectory.ts";
import {clutchWatchDiagnostic} from "./excitement_clutch.ts";
import {comebackWatchDiagnostic} from "./excitement_comeback.ts";
export function replayExcitement(input:ExcitementSample[]){
 const histories=new Map<number,ExcitementSample[]>();
 const counts:Record<string,Record<string,number>>={trajectory:{},clutch:{},comeback:{}};
 const forecasts: {game_id:number;at:number;signal:string;model:string;elapsed:number;horizon_seconds:number}[]=[];
 const seen=new Set<string>();let accepted=0,duplicates=0,invalid=0;
 const sorted=input.slice().sort((a,b)=>a.at-b.at||a.game_id-b.game_id);
 const frequency=new Map<string,number>();
 for(const s of sorted){
 if(!s||!Number.isSafeInteger(s.game_id)||s.game_id<=0||!Number.isFinite(s.at)||!Number.isFinite(s.elapsed)||s.elapsed<0||s.elapsed>4080||!Number.isFinite(s.rating)||s.rating<0||s.rating>100||!Number.isInteger(s.period)||s.period<1||s.period>8||![s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)||typeof s.paused!=="boolean"){invalid++;continue;}
 const key=s.game_id+":"+s.at;frequency.set(key,(frequency.get(key)||0)+1);
 }
 for(const s of sorted){
 if(!s||!Number.isSafeInteger(s.game_id)||s.game_id<=0||!Number.isFinite(s.at))continue;
 const key=s.game_id+":"+s.at;
 if(!frequency.has(key))continue;
 if(frequency.get(key)!>1){duplicates++;histories.delete(s.game_id);continue;}
 if(seen.has(key))continue;seen.add(key);
 if(s.paused){histories.delete(s.game_id);continue;}
 let h=histories.get(s.game_id)||[];
 const last=h.at(-1);
 if(last&&(s.at-last.at>45||s.period!==last.period||s.elapsed<last.elapsed||s.home<last.home||s.away<last.away))h=[];
 h=[...h,s].filter(x=>s.at-x.at<=300&&s.elapsed-x.elapsed<=180).slice(-128);
 histories.set(s.game_id,h);accepted++;
 const results={trajectory:excitementTrajectoryDiagnostic(h,s.at),clutch:clutchWatchDiagnostic(h,s.at),comeback:comebackWatchDiagnostic(h,s.at)};
 for(const name of ["trajectory","clutch","comeback"] as const){
 const d=results[name];counts[name][d.reason]=(counts[name][d.reason]||0)+1;
 if(d.watch)forecasts.push({game_id:s.game_id,at:s.at,signal:d.watch.signal,model:d.watch.model,elapsed:d.watch.elapsed,horizon_seconds:d.watch.horizon_seconds});
 }
 }
 return {accepted,duplicates,invalid,counts,forecasts};
}
