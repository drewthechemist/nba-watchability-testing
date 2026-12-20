import type {ExcitementSample} from "./excitement_trajectory.ts";
import {adaptPlayerBox} from "./player_forecast_adapter.ts";
type Box={game_id:number;observed_at:number;box:unknown};
export function diagnoseClockAlignment(gameRows:ExcitementSample[],boxes:Box[]){
 const games=new Map<number,ExcitementSample[]>();
 for(const g of gameRows){if(!Number.isFinite(g.at)||!Number.isFinite(g.elapsed)||!Number.isSafeInteger(g.game_id))continue;const h=games.get(g.game_id)||[];h.push(g);games.set(g.game_id,h);}
 for(const h of games.values())h.sort((a,b)=>a.at-b.at);
 const cursors=new Map<number,number>(),thresholds=[5,10,15,20,30,45],coverage=thresholds.map(seconds=>({seconds,matched:0})),reasons:Record<string,number>={},ages:number[]=[];
 let valid_boxes=0,invalid_boxes=0,future_only=0;
 const counts=new Map<string,number>();for(const b of boxes){const k=b.game_id+":"+b.observed_at;counts.set(k,(counts.get(k)||0)+1);}
 const reject=(reason:string)=>{reasons[reason]=(reasons[reason]||0)+1;};
 for(const b of boxes.slice().sort((a,b)=>a.observed_at-b.observed_at||a.game_id-b.game_id)){
 const rows=counts.get(b.game_id+":"+b.observed_at)===1?adaptPlayerBox(b.box,b.game_id,b.observed_at):[];
 if(!rows.length){invalid_boxes++;continue;}valid_boxes++;
 const h=games.get(b.game_id)||[];let i=cursors.get(b.game_id)??-1;while(i+1<h.length&&h[i+1].at<=b.observed_at)i++;cursors.set(b.game_id,i);
 const g=h[i];if(!g){if(h.length)future_only++;reject("no_prior_clock");continue;}
 if(i>0&&h[i-1].at===g.at){reject("duplicate_clock");continue;}
 if(g.paused){reject("paused_clock");continue;}
 if(rows.some(p=>p.period!==g.period)){reject("period_mismatch");continue;}
 const age=b.observed_at-g.at;ages.push(age);
 for(const c of coverage)if(age<=c.seconds)c.matched++;
 reject(age<=15?"matched_15s":age<=30?"prior_clock_15_to_30s":age<=45?"prior_clock_30_to_45s":"prior_clock_over_45s");
 }
 ages.sort((a,b)=>a-b);
 const quantile=(q:number)=>ages.length?ages[Math.floor((ages.length-1)*q)]:null;
 return {version:"clock-alignment-diagnostics-v1",visibility:"private",scope:"backward-only clock join; thresholds are diagnostic, not permission to relax freshness; no interpolation or future clocks",valid_boxes,invalid_boxes,future_only,reasons,coverage:coverage.map(c=>({...c,rate:valid_boxes?c.matched/valid_boxes:null})),clock_age_seconds:{median:quantile(.5),p90:quantile(.9),maximum:ages.at(-1)??null}};
}
