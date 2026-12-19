import {excitementTrajectory,type ExcitementSample} from "./excitement_trajectory.ts";
import {clutchWatch} from "./excitement_clutch.ts";
import {comebackWatch} from "./excitement_comeback.ts";
// Priority is editorial ordering, not a probability or public rating.
export function unifiedWatch(samples:ExcitementSample[],now:number){
 const trajectory=excitementTrajectory(samples,now),clutch=clutchWatch(samples,now),comeback=comebackWatch(samples,now);
 const signals=[clutch,comeback,trajectory].filter(x=>x!==null);
 if(!signals.length)return null;
 const primary=clutch??comeback??trajectory!;
 const last=samples.at(-1)!;
 return {game_id:primary.game_id,observed_at:primary.observed_at,primary:primary.signal,priority:clutch?3:comeback?2:1,current_rating:last.rating,horizon_seconds:primary.horizon_seconds,signals,model:"unified-watch-v1",calibrated:false,visibility:"private"};
}
export function rankWatches(histories:ExcitementSample[][],now:number){
 const seen=new Set<number>(),duplicates=new Set<number>();
 for(const h of histories){const id=h.at(-1)?.game_id;if(id===undefined)continue;if(seen.has(id))duplicates.add(id);seen.add(id);}
 return histories.map(h=>unifiedWatch(h,now)).filter(x=>x!==null&&!duplicates.has(x.game_id)).sort((a,b)=>b.priority-a.priority||b.current_rating-a.current_rating||a.game_id-b.game_id);
}
