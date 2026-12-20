import {excitementTrajectoryDiagnostic,type ExcitementSample} from "./excitement_trajectory.ts";
export const challengerModels=["trajectory-sustained-v1","trajectory-recent-momentum-v1"] as const;
export type ChallengerModel=typeof challengerModels[number];
// Both challengers retain all incumbent eligibility gates except its projection gate.
// Targets and horizons remain identical to the incumbent.
export function challengerTrajectory(samples:ExcitementSample[],now:number,model:ChallengerModel){
 const base=excitementTrajectoryDiagnostic(samples,now);
 if(base.reason!=="qualified"&&base.reason!=="projected_threshold_not_met")return null;
 const last=samples.at(-1)!;
 if(last.rating>=80)return null;
 const h=samples.filter(s=>last.elapsed-s.elapsed<=180&&last.at-s.at<=300);
 const first=h[0],dt=last.elapsed-first.elapsed;
 const end=last.period<=4?2880:2880+(last.period-4)*300;
 const horizon=Math.min(180,end-last.elapsed);
 const gain=last.rating-first.rating;
 // Only one rating per distinct game-clock value. Keep the last observed rating.
 const byClock=new Map<number,ExcitementSample>();
 for(const s of h)byClock.set(s.elapsed,s);
 const points=[...byClock.values()];
 if(points.length<4||dt<60)return null;
 let uplift=0;
 if(model==="trajectory-sustained-v1"){
  let up=0,down=0;
  for(let i=1;i<points.length;i++){const d=points[i].rating-points[i-1].rating;if(d>0)up+=d;else down-=d;}
  const efficiency=up+down>0?(up-down)/(up+down):0;
  if(efficiency<0.6||gain<8)return null;
  uplift=Math.min(15,Math.max(0,gain/dt*horizon)*0.5*efficiency);
 }else if(model==="trajectory-recent-momentum-v1"){
  const recent=points.filter(s=>last.elapsed-s.elapsed<=75);
  const a=recent[0],span=last.elapsed-a.elapsed;
  if(recent.length<3||span<30||last.rating-a.rating<4)return null;
  const recentSlope=(last.rating-a.rating)/span,fullSlope=gain/dt;
  if(recentSlope<=0||fullSlope<=0)return null;
  uplift=Math.min(15,Math.max(0,(0.6*recentSlope+0.4*fullSlope)*horizon)*0.5);
 }else return null;
 const projected=Math.min(100,last.rating+uplift);
 if(projected<80)return null;
 return {game_id:last.game_id,observed_at:last.at,elapsed:last.elapsed,horizon_seconds:horizon,current_rating:last.rating,projected_rating:Math.round(projected*10)/10,signal:"rising_excitement",model,calibrated:false,visibility:"private"};
}
