// Research baseline, not a calibrated probability or public rating adjustment.
// Times are seconds, scores are the incumbent Hooptensity rating (0–100).
export type ExcitementSample={game_id:number;at:number;elapsed:number;rating:number;home:number;away:number;period:number;paused:boolean};
const valid=(s:ExcitementSample)=>!!s&&Number.isSafeInteger(s.game_id)&&s.game_id>0&&Number.isFinite(s.at)&&Number.isFinite(s.elapsed)&&s.elapsed>=0&&s.elapsed<=4080&&Number.isFinite(s.rating)&&s.rating>=0&&s.rating<=100&&[s.home,s.away].every(x=>Number.isSafeInteger(x)&&x>=0)&&Number.isInteger(s.period)&&s.period>=1&&s.period<=8&&s.paused===false;
export function excitementTrajectoryDiagnostic(samples:ExcitementSample[],now:number){
 if(!Number.isFinite(now)||!Array.isArray(samples)||samples.length<3||samples.length>128||samples.some(s=>!valid(s)))return {reason:"invalid_input",watch:null} as const;
 const last=samples.at(-1)!;
 if(now<last.at||now-last.at>30)return {reason:"stale_sample",watch:null} as const;
 for(let i=1;i<samples.length;i++){
 const a=samples[i-1],b=samples[i];
 if(a.game_id!==b.game_id||b.at<=a.at||b.at-a.at>45||b.elapsed<a.elapsed||b.period!==a.period||b.home<a.home||b.away<a.away)return {reason:"discontinuous_history",watch:null} as const;
 }
 const window=samples.filter(s=>last.elapsed-s.elapsed<=180&&last.at-s.at<=300);
 const first=window[0],dt=last.elapsed-first.elapsed;
 if(window.length<3||dt<60||last.home+last.away===first.home+first.away)return {reason:"insufficient_progress_or_scoring",watch:null} as const;
 const gain=last.rating-first.rating,margin=Math.abs(last.home-last.away),closure=Math.abs(first.home-first.away)-margin;
 // Limit extrapolation to 3 game-clock minutes and remaining regulation/OT time.
 const end=last.period<=4?2880:2880+(last.period-4)*300;
 const horizon=Math.min(180,end-last.elapsed);
 if(horizon<30||margin>15||gain<8||closure<0)return {reason:"trajectory_gate",watch:null} as const;
 const projected=Math.min(100,last.rating+Math.min(15,Math.max(0,gain/dt*horizon)*0.5));
 if(projected<80||last.rating>=80)return {reason:"projected_threshold_not_met",watch:null} as const;
 return {reason:"qualified",watch:{game_id:last.game_id,observed_at:last.at,elapsed:last.elapsed,horizon_seconds:horizon,current_rating:last.rating,projected_rating:Math.round(projected*10)/10,rating_gain:gain,margin_closed:closure,signal:"rising_excitement",model:"trajectory-baseline-v1"}} as const;
}

export function excitementTrajectory(samples:ExcitementSample[],now:number){return excitementTrajectoryDiagnostic(samples,now).watch;}
