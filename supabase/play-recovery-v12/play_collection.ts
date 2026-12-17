import {selectPlays} from "./play_selection.ts";
import {analyzeHostedPlays,clockDiagnostics} from "./play_hosted_baseline.ts";
import {shadowPlay} from "./play_shadow.ts";
import type {Row} from "./momentum.ts";
type Signal={observed_at:number;attempted_at:number;home_score:number;away_score:number;period:number;bonus:number;reasons:string[]};
export type PlayHistory=Record<string,Signal>;
export async function collectPlays(rows:Row[],history:PlayHistory,remaining:number,allowance:number,deps:{now:()=>number;admit:(id:number)=>Promise<boolean>;fetchPlays:(id:number)=>Promise<unknown>}){
 const now=deps.now(),next:PlayHistory={},last:Record<string,number>={};
 for(const row of rows){const key=String(row.game_id),old=history[key];if(old&&Number.isFinite(old.attempted_at)&&old.attempted_at<=now&&now-old.attempted_at<=90){last[key]=old.attempted_at;const fresh=old.observed_at<=now&&now-old.observed_at<=30&&old.home_score===row.home_score&&old.away_score===row.away_score&&old.period===row.period;next[key]={...old,bonus:fresh?old.bonus:0,reasons:fresh?old.reasons:[]};}}
 // One request per invocation; preserve lease headroom and avoid burst contention.
 const selected=selectPlays(rows,last,now,remaining,Math.min(1,allowance));
 if(!selected.length)return {status:"idle",history:next};
 const id=selected[0].game_id,row=rows.find(r=>r.game_id===id)!;
 if(!await deps.admit(id))return {status:"deferred",history:next};
 const attempted=deps.now();
 const raw=await deps.fetchPlays(id),observed=deps.now();
 if(observed<attempted||observed-attempted>10||!raw||typeof raw!=="object"||(raw as any).meta?.next_cursor!=null)throw Error("incomplete or late plays");
 const signal=analyzeHostedPlays(raw,row,observed,observed);
 const shadow=shadowPlay(raw,row,attempted,observed);
 next[String(id)]={attempted_at:attempted,observed_at:observed,home_score:row.home_score,away_score:row.away_score,period:row.period,bonus:signal.valid?signal.bonus:0,reasons:signal.valid?signal.reasons:[]};
 return {status:signal.valid?"ok":"unmatched",history:next,rejection:signal.rejection,diagnostics:clockDiagnostics(raw,row),shadow};
}
