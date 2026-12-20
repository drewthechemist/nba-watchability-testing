import {excitementTrajectoryDiagnostic,type ExcitementSample} from "./excitement_trajectory.ts";
// Experimental context challenger; identical rating target and forecast horizon.
// No player or possession data is inferred from score changes.
export function contextTrajectory(samples:ExcitementSample[],now:number){
 const base=excitementTrajectoryDiagnostic(samples,now);
 if(base.reason!=="qualified"&&base.reason!=="projected_threshold_not_met")return null;
 const last=samples.at(-1)!;
 if(last.rating>=80)return null;
 const h=samples.filter(s=>last.elapsed-s.elapsed<=180&&last.at-s.at<=300);
 const first=h[0],dt=last.elapsed-first.elapsed;
 const end=last.period<=4?2880:2880+(last.period-4)*300;
 const horizon=Math.min(180,end-last.elapsed);
 const margin=Math.abs(last.home-last.away);
 const closure=Math.abs(first.home-first.away)-margin;
 const late=last.period>=4&&end-last.elapsed<=480;
 const close=margin<=5;
 const points=[...new Map(h.map(s=>[s.elapsed,s])).values()];
 if(points.length<4||dt<60)return null;
 const gain=last.rating-first.rating;
 // Conservative early-game damping; late close games receive a modest premium.
 const context=late&&close?1.2:margin>8?0.65:last.period<=2?0.8:1;
 const uplift=Math.min(15,Math.max(0,gain/dt*horizon)*0.5*context);
 const projected=Math.min(100,last.rating+uplift);
 if(projected<80)return null;
 return {game_id:last.game_id,observed_at:last.at,elapsed:last.elapsed,horizon_seconds:horizon,current_rating:last.rating,projected_rating:Math.round(projected*10)/10,signal:"rising_excitement",model:"trajectory-context-v1",context:late&&close?"late_close_game":margin>8?"wider_margin":last.period<=2?"early_game":"standard",margin_closed:closure,calibrated:false,visibility:"private"};
}
