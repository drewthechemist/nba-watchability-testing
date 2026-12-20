import {excitementTrajectory,type ExcitementSample} from "./excitement_trajectory.ts";
// Evaluate observed threshold crossings, not subjective viewer satisfaction.
// A gap, period change or end of available data censors an unresolved forecast.
export function evaluateTrajectory(input:ExcitementSample[]){
 const groups=new Map<number,ExcitementSample[]>();
 for(const s of input){const a=groups.get(s.game_id)||[];a.push(s);groups.set(s.game_id,a);}
 let alerts=0,hits=0,misses=0,censored=0,crossings=0,coveredCrossings=0,lead=0;
 for(const rows of groups.values()){
 const history:ExcitementSample[]=[];
 let pending:ReturnType<typeof excitementTrajectory>=null;
 for(const s of rows){
 const prev=history.at(-1);
 const discontinuity=!!prev&&(s.at<=prev.at||s.at-prev.at>45||s.elapsed<prev.elapsed||s.period!==prev.period||s.home<prev.home||s.away<prev.away);
 if(discontinuity||s.paused||!Number.isFinite(s.rating)||s.rating<0||s.rating>100){
 if(pending)censored++;pending=null;history.length=0;continue;
 }
 const crossing=!!prev&&prev.rating<80&&s.rating>=80;
 if(crossing)crossings++;
 if(pending){
 const dt=s.elapsed-pending.elapsed;
 if(s.at-pending.observed_at>900){censored++;pending=null;}
 else if(dt>pending.horizon_seconds){misses++;pending=null;}
 else if(crossing){hits++;coveredCrossings++;lead+=dt;pending=null;}
 else if(dt===pending.horizon_seconds){misses++;pending=null;}
 }
 history.push(s);while(history.length>128||s.elapsed-history[0].elapsed>180||s.at-history[0].at>300)history.shift();
 if(!pending){const signal=excitementTrajectory(history,s.at);if(signal){alerts++;pending=signal;}}
 }
 if(pending)censored++;
 }
 return {alerts,hits,misses,censored,crossings,coveredCrossings,precision:hits+misses?hits/(hits+misses):null,observedCrossingRecall:crossings?coveredCrossings/crossings:null,meanLeadSeconds:hits?lead/hits:null};
}
