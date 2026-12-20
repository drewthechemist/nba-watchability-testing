import type {ExcitementSample} from "./excitement_trajectory.ts";
// Forecast target: margin <=5 during final five regulation minutes.
// Heuristic watch candidate, NOT a calibrated probability.
export function clutchWatchDiagnostic(samples:ExcitementSample[],now:number){
 if(!Number.isFinite(now)||!Array.isArray(samples)||samples.length<3||samples.length>128)return {reason:"invalid_input",watch:null} as const;
 if(samples.some(s=>!s||!Number.isSafeInteger(s.game_id)||s.game_id<=0||s.period!==4||s.paused!==false||!Number.isFinite(s.at)||!Number.isFinite(s.elapsed)||s.elapsed<2160||s.elapsed>=2880||![s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)))return {reason:"outside_fourth_quarter",watch:null} as const;
 const last=samples.at(-1)!;
 if(now<last.at||now-last.at>30)return {reason:"stale_sample",watch:null} as const;
 for(let i=1;i<samples.length;i++){
 const a=samples[i-1],b=samples[i];
 if(b.game_id!==a.game_id||b.at<=a.at||b.at-a.at>45||b.elapsed<a.elapsed||b.home<a.home||b.away<a.away)return {reason:"discontinuous_history",watch:null} as const;
 }
 const untilClutch=2580-last.elapsed;
 if(untilClutch<=0||untilClutch>180)return {reason:"outside_clutch_forecast_window",watch:null} as const;
 const window=samples.filter(s=>last.elapsed-s.elapsed<=180&&last.at-s.at<=300);
 const first=window[0],dt=last.elapsed-first.elapsed;
 if(window.length<3||dt<60||last.home+last.away===first.home+first.away)return {reason:"insufficient_progress_or_scoring",watch:null} as const;
 const margin=Math.abs(last.home-last.away),closure=Math.abs(first.home-first.away)-margin;
 if(margin>10||closure<0)return {reason:"margin_gate",watch:null} as const;
 const sustainedClose=window.every(s=>Math.abs(s.home-s.away)<=5);
 const closing=margin>5&&closure>=4&&margin-0.5*closure/dt*untilClutch<=5;
 if(!sustainedClose&&!closing)return {reason:"closing_trend_not_met",watch:null} as const;
 return {reason:"qualified",watch:{game_id:last.game_id,observed_at:last.at,elapsed:last.elapsed,horizon_seconds:untilClutch+120,current_margin:margin,margin_closed:closure,signal:"clutch_finish_watch",reason:sustainedClose?"sustained_close_game":"closing_margin",model:"clutch-watch-v1"}} as const;
}

export function clutchWatch(samples:ExcitementSample[],now:number){return clutchWatchDiagnostic(samples,now).watch;}
