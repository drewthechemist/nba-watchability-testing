import type {PlayerObservation} from "./player_forecast_adapter.ts";
import type {ScoringBaseline} from "./player_forecast_acceleration.ts";
export function sustainedScoring(rows:PlayerObservation[],base:ScoringBaseline,now:number){
 if(!base||!Number.isFinite(base.points_per_game)||base.points_per_game<5||!Number.isFinite(base.minutes_per_game)||base.minutes_per_game<10||base.minutes_per_game>48||!Number.isSafeInteger(base.games)||base.games<10||rows.length<3||rows.length>128||!Number.isFinite(now))return null;
 const s=rows.at(-1)!;
 if(!s||now<s.at||now-s.at>45||s.period>3||s.minutes<10)return null;
 for(let i=0;i<rows.length;i++){const x=rows[i],p=rows[i-1];if(!x||x.game_id!==s.game_id||x.player_id!==s.player_id||x.team_id!==s.team_id||![x.at,x.minutes,x.points,x.period].every(Number.isFinite)||x.minutes<0||x.minutes>48||!Number.isSafeInteger(x.points)||x.points<0||!Number.isInteger(x.period)||x.period<1||x.period>3||p&&(x.at<=p.at||x.at-p.at>120||x.minutes<p.minutes||x.points<p.points||x.period<p.period||x.period-p.period>1))return null;}
 const target=Math.ceil(Math.max(base.points_per_game+8,base.points_per_game*1.4)),normal=base.points_per_game/base.minutes_per_game,remaining=base.minutes_per_game-s.minutes;
 if(s.points>=target||remaining<3||s.points/s.minutes<1.35*normal)return null;
 const recent=rows.filter(x=>s.at-x.at<=480&&s.minutes-x.minutes<=5),first=recent[0];
 if(!first||recent.length<3||s.minutes-first.minutes<3||(s.points-first.points)/(s.minutes-first.minutes)<1.1*normal)return null;
 const projected=s.points+remaining*(0.55*normal+0.45*Math.min(s.points/s.minutes,normal*3));
 if(projected<target)return null;
 return {game_id:s.game_id,player_id:s.player_id,observed_at:s.at,points:s.points,minutes:s.minutes,projected_points:Math.round(projected*10)/10,signal:"sustained_scoring",model:"player-sustained-scoring-v1",calibrated:false,visibility:"private"};
}
