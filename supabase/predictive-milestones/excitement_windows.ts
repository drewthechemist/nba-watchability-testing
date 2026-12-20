import type {ClockedObservation,MilestoneCategory} from "./excitement_player_urgency.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";

const horizons=[60,120,180] as const;
export type WindowEstimate={seconds:number;prior:number;adaptive:number;decay:number};
export type WindowEvidence={estimates:WindowEstimate[];below:number;crossed:number|null;warningFloor:number};

// Count events in active game time. Points arrive in clusters. The assumed
// one/two/three-point mix is a sensitivity model, not fitted shot frequencies.
export function tail(mean:number,needed:number,scoring:boolean){
 if(!Number.isFinite(mean)||mean<0||!Number.isSafeInteger(needed)||needed<1||needed>150)
   throw Error("Invalid count model input");
 const weights=scoring?[0.2,0.6,0.2]:[1];
 const lambda=mean/(scoring?2:1);
 const mass=[Math.exp(-lambda)];
 for(let n=1;n<needed;n++){
   let sum=0;
   for(let j=1;j<=Math.min(n,weights.length);j++)sum+=j*weights[j-1]*mass[n-j];
   mass.push(lambda*sum/n);
 }
 return Math.min(1,Math.max(0,1-mass.reduce((a,b)=>a+b,0)));
}

// Called only on validated urgency histories, before reading future observations.
export function windows(first:ClockedObservation,last:ClockedObservation,base:AllAroundBaseline,
 category:MilestoneCategory,remaining:number):WindowEvidence{
 const result:WindowEvidence={estimates:[],below:0,crossed:null,warningFloor:0};
 const g=last.game,elapsed=g.elapsed-first.game.elapsed;
 const played=60*(last.player.minutes-first.player.minutes);
 const recent=last.player[category]-first.player[category];
 const avg=base[category==="points"?"points_per_game":category==="rebounds"?"rebounds_per_game":"assists_per_game"];
 if(![elapsed,played,recent,avg,base.minutes_per_game,g.elapsed].every(Number.isFinite)||
    elapsed<120||played<90||played>elapsed+15||recent<0||avg<0||
    base.minutes_per_game<10||base.minutes_per_game>48||remaining>150)return result;
 const rate=avg/(60*base.minutes_per_game);
 const runRate=(recent+120*rate)/(played+120);
 const share=Math.min(1,played/elapsed);
 const age=Math.max(0,last.player.at-g.at);
 for(const seconds of horizons){
   if(seconds+age>720*g.period-g.elapsed)continue;
   const exposure=seconds*share;
   // Integrate a transient rate deviation with a 60 game-second time constant.
   const expected=rate*exposure+(runRate-rate)*share*60*(-Math.expm1(-seconds/60));
   result.estimates.push({seconds,prior:tail(rate*exposure,remaining,category==="points"),
     decay:tail(expected,remaining,category==="points"),adaptive:tail(runRate*exposure,remaining,category==="points")});
 }
 return result;
}

export function observe(w:WindowEvidence,dt:number,wall:number,reached:boolean){
 if(w.crossed!==null||dt<w.below||wall<0||![dt,wall].every(Number.isFinite))return;
 if(reached)w.crossed=dt;
 else {w.below=dt;w.warningFloor=wall;}
}

export function summarizeWindows(rows:WindowEvidence[]){
 return horizons.map(seconds=>{
   let eligible=0,hits=0,misses=0,priorError=0,adaptiveError=0;
   let decayError=0,decayAlerts=0,decayHits=0,decayFalse=0;
   let alerts=0,falseAlarms=0,alertHits=0,confirmedNotice=0;
   for(const w of rows){
     const e=w.estimates.find(x=>x.seconds===seconds);
     if(!e)continue;
     eligible++;
     const alert=e.adaptive>=0.5;
     if(alert)alerts++;
     if(e.decay>=.5)decayAlerts++;
     const hit=w.crossed!==null&&w.crossed<=seconds;
     if(!hit&&w.below<seconds)continue;
     if(hit)hits++;else misses++;
     if(alert&&hit){alertHits++;if(w.warningFloor>=30)confirmedNotice++;}
     if(alert&&!hit)falseAlarms++;
     if(e.decay>=.5){if(hit)decayHits++;else decayFalse++;}
     decayError+=(e.decay-Number(hit))**2;
     priorError+=(e.prior-Number(hit))**2;
     adaptiveError+=(e.adaptive-Number(hit))**2;
   }
   const n=hits+misses;
   return {seconds,eligible,hits,misses,unknown:eligible-n,
     decay_brier:n?decayError/n:null,decayAlerts,decayHits,decayFalse,decayUnknown:decayAlerts-decayHits-decayFalse,
     prior_brier:n?priorError/n:null,adaptive_brier:n?adaptiveError/n:null,
     alerts,alertHits,falseAlarms,unknownAlerts:alerts-alertHits-falseAlarms,
     alert_hits_with_30s_below_target_evidence:confirmedNotice};
 });
}
