import type {PlayerObservation} from "./player_forecast_adapter.ts";
export type AllAroundBaseline={points_per_game:number;rebounds_per_game:number;assists_per_game:number;minutes_per_game:number;games:number};
export function tripleDoubleForecast(rows:PlayerObservation[],b:AllAroundBaseline,now:number,pointsTarget:10|25=10){
 if(!b||![b.points_per_game,b.rebounds_per_game,b.assists_per_game,b.minutes_per_game,now].every(Number.isFinite)||b.points_per_game<0||b.rebounds_per_game<0||b.assists_per_game<0||b.minutes_per_game<10||b.minutes_per_game>48||!Number.isSafeInteger(b.games)||b.games<10||rows.length<3||rows.length>128||![10,25].includes(pointsTarget))return null;
 const s=rows.at(-1)!;
 if(!s||s.period>3||s.minutes<12||now<s.at||now-s.at>45)return null;
 for(let i=0;i<rows.length;i++){const x=rows[i],p=rows[i-1];if(!x||x.game_id!==s.game_id||x.player_id!==s.player_id||x.team_id!==s.team_id||![x.at,x.minutes,x.points,x.assists,x.rebounds,x.period].every(Number.isFinite)||x.minutes<0||x.minutes>48||![x.points,x.assists,x.rebounds].every(v=>Number.isSafeInteger(v)&&v>=0)||!Number.isInteger(x.period)||x.period<1||x.period>3||p&&(x.at<=p.at||x.at-p.at>120||x.minutes<p.minutes||x.points<p.points||x.assists<p.assists||x.rebounds<p.rebounds||x.period<p.period||x.period-p.period>1))return null;}
 const remaining=b.minutes_per_game-s.minutes;
 if(remaining<3||s.minutes-rows[0].minutes<2||s.points>=pointsTarget&&s.rebounds>=10&&s.assists>=10)return null;
 const estimate=(value:number,average:number)=>value+remaining*(0.6*average/b.minutes_per_game+0.4*value/s.minutes);
 const projections={points:estimate(s.points,b.points_per_game),rebounds:estimate(s.rebounds,b.rebounds_per_game),assists:estimate(s.assists,b.assists_per_game)};
 if(projections.points<pointsTarget||projections.rebounds<10||projections.assists<10)return null;
 return {game_id:s.game_id,player_id:s.player_id,observed_at:s.at,points_target:pointsTarget,actual:{points:s.points,rebounds:s.rebounds,assists:s.assists},projected:Object.fromEntries(Object.entries(projections).map(([k,v])=>[k,Math.round(v*10)/10])),model:"player-triple-double-v1",visibility:"private",calibrated:false};
}
