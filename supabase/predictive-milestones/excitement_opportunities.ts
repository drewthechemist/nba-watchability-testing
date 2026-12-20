import {compareTrajectories} from "./excitement_compare.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
// Observed threshold crossings, not independent fan satisfaction labels.
// Require continuous preceding history and a full 180 game-second lookback.
export function evaluateOpportunities(input:ExcitementSample[]){
 const report=compareTrajectories(input);
 if(report.invalid)throw Error("Invalid archive");
 const rows=input.slice().sort((a,b)=>a.at-b.at||a.game_id-b.game_id);
 const freq=new Map<string,number>(),history=new Map<number,ExcitementSample[]>();
 for(const s of rows){const k=s.game_id+":"+s.at;freq.set(k,(freq.get(k)||0)+1);}
 const events:{game_id:number;period:number;at:number;elapsed:number;eligible:boolean}[]=[];
 for(const s of rows){
 let h=history.get(s.game_id)||[];const p=h.at(-1);
 if(s.paused||freq.get(s.game_id+":"+s.at)!>1){history.delete(s.game_id);continue;}
 if(p&&(s.at-p.at>45||s.period!==p.period||s.elapsed<p.elapsed||s.home<p.home||s.away<p.away))h=[];
 const prev=h.at(-1);
 if(prev&&prev.rating<80&&s.rating>=80){
 const eligible=h.some(a=>s.elapsed-a.elapsed>=180)&&s.elapsed>prev.elapsed;
 events.push({game_id:s.game_id,period:s.period,at:s.at,elapsed:s.elapsed,eligible});
 }
 h.push(s);
 // Retain a lookback boundary, without permitting cross-period matches.
 while(h.length>1&&s.elapsed-h[1].elapsed>=180)h.shift();
 history.set(s.game_id,h);
 }
 const eligible=events.filter(e=>e.eligible);
 return {observed_crossings:events.length,eligible_crossings:eligible.length,excluded_crossings:events.length-eligible.length,models:report.models.map(m=>{
 const hits=report.episodes.filter(e=>e.forecast.model===m.model&&e.status==="hit");
 const detected=eligible.filter(e=>hits.some(h=>h.forecast.game_id===e.game_id&&h.period===e.period&&h.forecast.observed_at<e.at&&h.forecast.elapsed<e.elapsed&&h.forecast.elapsed+h.forecast.horizon_seconds>=e.elapsed&&h.lead_seconds!==null&&h.forecast.elapsed+h.lead_seconds===e.elapsed)).length;
 return {model:m.model,detected,missed:eligible.length-detected,observed_recall:eligible.length?detected/eligible.length:null};
 }),events};
}
