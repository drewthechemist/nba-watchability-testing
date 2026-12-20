import type {ExcitementSample} from "./excitement_trajectory.ts";
// Research-only forecast candidate: a trailing team may cut its deficit to five
// within three game-clock minutes. Not a calibrated win probability.
export function comebackWatchDiagnostic(samples:ExcitementSample[],now:number){
 if(!Number.isFinite(now)||!Array.isArray(samples)||samples.length<3||samples.length>128)return {reason:"invalid_input",watch:null} as const;
 if(samples.some(s=>!s||!Number.isSafeInteger(s.game_id)||s.game_id<=0||s.paused!==false||!Number.isInteger(s.period)||s.period<3||s.period>4||!Number.isFinite(s.at)||!Number.isFinite(s.elapsed)||s.elapsed<(s.period-1)*720||s.elapsed>=s.period*720||![s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)))return {reason:"outside_late_game_or_invalid_sample",watch:null} as const;
 const last=samples.at(-1)!;
 if(now<last.at||now-last.at>30)return {reason:"stale_sample",watch:null} as const;
 for(let i=1;i<samples.length;i++){
 const a=samples[i-1],b=samples[i];
 if(b.game_id!==a.game_id||b.period!==a.period||b.at<=a.at||b.at-a.at>45||b.elapsed<a.elapsed||b.home<a.home||b.away<a.away)return {reason:"discontinuous_history",watch:null} as const;
 }
 const trailing=last.home<last.away?"home":"away";
 const deficit=(s:ExcitementSample)=>trailing==="home"?s.away-s.home:s.home-s.away;
 const current=deficit(last);
 if(current<6||current>12)return {reason:"current_deficit_gate",watch:null} as const;
 const window=samples.filter(s=>last.elapsed-s.elapsed<=180&&last.at-s.at<=300);
 if(window.length<3||window.some(s=>deficit(s)<=0))return {reason:"insufficient_history_or_trailing_team_changed",watch:null} as const;
 const first=window[0],dt=last.elapsed-first.elapsed,initial=deficit(first),closed=initial-current;
 if(dt<60||initial<14||closed<8||deficit(window.at(-2)!)<current)return {reason:"comeback_trend_gate",watch:null} as const;
 const horizon=Math.min(180,last.period*720-last.elapsed);
 if(horizon<45||current-0.5*closed/dt*horizon>5)return {reason:"projected_deficit_gate",watch:null} as const;
 return {reason:"qualified",watch:{game_id:last.game_id,observed_at:last.at,elapsed:last.elapsed,horizon_seconds:horizon,trailing_team:trailing,initial_deficit:initial,current_deficit:current,margin_closed:closed,signal:"comeback_watch",model:"comeback-watch-v1"}} as const;
}

export function comebackWatch(samples:ExcitementSample[],now:number){return comebackWatchDiagnostic(samples,now).watch;}
