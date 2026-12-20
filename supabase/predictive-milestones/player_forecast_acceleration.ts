import type {PlayerObservation} from "./player_forecast_adapter.ts";
// Explicit units: historical points per game and minutes per game.
// Do not pass benchmark rating means or career-high values here.
export type ScoringBaseline={points_per_game:number;minutes_per_game:number;games:number};
export function scoringAcceleration(rows:PlayerObservation[],baseline:ScoringBaseline,now:number){
 if(!baseline||!Number.isFinite(baseline.points_per_game)||baseline.points_per_game<5||!Number.isFinite(baseline.minutes_per_game)||baseline.minutes_per_game<10||baseline.minutes_per_game>48||!Number.isSafeInteger(baseline.games)||baseline.games<10||!Array.isArray(rows)||rows.length<3||rows.length>128||!Number.isFinite(now))return null;
 const last=rows.at(-1)!;
 if(!last||now-last.at<0||now-last.at>45||last.period>4)return null;
 for(let i=0;i<rows.length;i++){
 const s=rows[i],p=rows[i-1];
 if(!s||s.game_id!==last.game_id||s.player_id!==last.player_id||s.team_id!==last.team_id||![s.at,s.minutes,s.points,s.period].every(Number.isFinite)||s.points<0||s.minutes<0||s.minutes>48||!Number.isInteger(s.points)||!Number.isInteger(s.period)||s.period<1||s.period>4||p&&(s.at<=p.at||s.at-p.at>120||s.points<p.points||s.minutes<p.minutes||s.period<p.period||s.period-p.period>1))return null;
 }
 const recent=rows.filter(s=>last.at-s.at<=480&&last.minutes-s.minutes<=5);
 const first=recent[0];if(!first||recent.length<3)return null;
 const mins=last.minutes-first.minutes,pts=last.points-first.points;
 if(mins<2||pts<6||last.minutes<8)return null;
 const normal=baseline.points_per_game/baseline.minutes_per_game;
 const rate=pts/mins,overall=last.points/last.minutes;
 if(rate<normal*1.6||overall<normal*1.15)return null;
 // Conservative blended pace, no claim of calibrated probability or guaranteed rotation.
 const remaining=Math.max(0,Math.min(48-last.minutes,baseline.minutes_per_game-last.minutes));
 if(remaining<3||last.period===4)return null;
 const projected=last.points+remaining*(0.6*normal+0.25*overall+0.15*Math.min(rate,normal*3));
 if(projected<baseline.points_per_game+8||projected<baseline.points_per_game*1.4)return null;
 return {game_id:last.game_id,player_id:last.player_id,observed_at:last.at,points:last.points,minutes:last.minutes,recent_points:pts,recent_minutes:mins,recent_rate_ratio:rate/normal,projected_points:Math.round(projected*10)/10,signal:"scoring_acceleration",model:"player-scoring-acceleration-v1",calibrated:false,visibility:"private"};
}
