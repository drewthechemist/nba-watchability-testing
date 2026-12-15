// Pure challenger with normalized inputs, not a provider response adapter.
// Probabilities are fractions from 0 to 1; provider scale must be verified separately.
import type {Row} from "./momentum.ts";
export type ProbabilitySample={game_id:number;observed_at:number;elapsed:number;home_score:number;away_score:number;home_probability:number};
const valid=(s:ProbabilitySample,id:number)=>!!s&&s.game_id===id&&Number.isFinite(s.observed_at)&&Number.isFinite(s.elapsed)&&s.elapsed>=0&&Number.isSafeInteger(s.home_score)&&s.home_score>=0&&Number.isSafeInteger(s.away_score)&&s.away_score>=0&&Number.isFinite(s.home_probability)&&s.home_probability>=0&&s.home_probability<=1;
export function probabilitySwing(row:Row,samples:ProbabilitySample[],now:number,elapsed:number){
 const empty={valid:false,bonus:0,reasons:[] as string[]};
 if(!Number.isFinite(now)||!Number.isFinite(elapsed)||!Array.isArray(samples)||!samples.length||samples.length>128||samples.some(s=>!valid(s,row.game_id)))return empty;
 const latest=samples.at(-1)!;
 if(now-latest.observed_at<0||now-latest.observed_at>30||latest.elapsed>elapsed||elapsed-latest.elapsed>60||latest.home_score!==row.home_score||latest.away_score!==row.away_score)return empty;
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i];
  if(b.observed_at<=a.observed_at||b.elapsed<a.elapsed||b.home_score<a.home_score||b.away_score<a.away_score)return empty;
 }
 let best=0;let reason="";
 for(const p of samples.slice(0,-1)){
  const dt=latest.elapsed-p.elapsed,age=latest.observed_at-p.observed_at;
  if(dt<30||dt>180||age>600)continue;
  const gain=latest.home_probability-p.home_probability;
  const old=gain>=0?p.home_probability:1-p.home_probability;
  const current=gain>=0?latest.home_probability:1-latest.home_probability;
  const shift=Math.abs(gain);
  if(current<.25||current>.85||Math.abs(row.home_score-row.away_score)>12)continue;
  const bonus=old<=.15&&current>=.4&&shift>=.25-1e-9?12:shift>=.30-1e-9?10:shift>=.20-1e-9?6:0;
  if(bonus>best){
   best=bonus;
   const team=row.matchup.split(" @ ")[gain>=0?1:0];
   reason=team+": win probability rose from "+Math.round(old*100)+"% to "+Math.round(current*100)+"% in a recent game-clock window";
  }
 }
 return {valid:true,bonus:best,reasons:reason?[reason]:[]};
}
export function combineSignals(base:number,momentum:number,plays:number,probability:number,achievement:number){
 // All game-flow signals overlap conceptually: use max, never sum.
 const flow=Math.max(0,momentum,plays,probability);
 return Math.round(Math.min(100,Math.max(base+flow,achievement))*10)/10;
}
