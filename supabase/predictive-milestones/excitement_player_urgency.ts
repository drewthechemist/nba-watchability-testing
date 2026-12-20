import type {PlayerObservation} from "./player_forecast_adapter.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
export type MilestoneCategory="points"|"rebounds"|"assists";
export type ClockedObservation={player:PlayerObservation;game:ExcitementSample};
export function milestoneUrgency(rows:ClockedObservation[],category:MilestoneCategory,target:number,now:number){
 if(!["points","rebounds","assists"].includes(category)||!Number.isSafeInteger(target)||target<1||!Number.isFinite(now)||rows.length<3||rows.length>128)return null;
 const last=rows.at(-1)!,s=last.player,g=last.game;
 if(now<Math.max(s.at,g.at)||now-Math.min(s.at,g.at)>30||s[category]>=target||s[category]<0||g.period<1||g.period>4)return null;
 for(let i=0;i<rows.length;i++){
 const x=rows[i],p=x.player,c=x.game,prev=rows[i-1];
 if(![p.at,c.at,c.elapsed,p.minutes,p[category]].every(Number.isFinite)||!Number.isSafeInteger(p[category])||p[category]<0||p.minutes<0||p.minutes>48||p.game_id!==s.game_id||p.player_id!==s.player_id||p.team_id!==s.team_id||c.game_id!==s.game_id||c.paused!==false||p.period!==c.period||c.period!==g.period||c.elapsed<(c.period-1)*720||c.elapsed>c.period*720||c.at>p.at||p.at-c.at>15)return null;
 if(prev&&(p.at<=prev.player.at||p.at-prev.player.at>120||c.at<=prev.game.at||c.elapsed<prev.game.elapsed||p.minutes<prev.player.minutes||p[category]<prev.player[category]))return null;
 }
 const recent=rows.filter(x=>g.elapsed-x.game.elapsed<=240&&s.at-x.player.at<=480);
 if(recent.length<3)return null;
 const first=recent[0],elapsed=g.elapsed-first.game.elapsed,progress=s[category]-first.player[category],minutes=s.minutes-first.player.minutes;
 if(elapsed<120||minutes<1.5||progress<(category==="points"?4:2)||minutes*60>elapsed+15)return null;
 const remaining=target-s[category],raw=remaining*elapsed/progress;
 // Damp observed rate by 25%; this is a heuristic clock estimate, not a probability.
 const eta=Math.ceil(raw/0.75/15)*15;
 if(eta<30||eta>300||eta>g.period*720-g.elapsed)return null;
 return {game_id:s.game_id,player_id:s.player_id,category,target,current:s[category],observed_at:Math.min(s.at,g.at),game_elapsed:g.elapsed,estimated_game_seconds:eta,remaining,model:"milestone-urgency-v1",calibrated:false,visibility:"private"};
}
