import {scoringAcceleration,type ScoringBaseline} from "./player_forecast_acceleration.ts";
import {sustainedScoring} from "./player_forecast_sustained.ts";
import type {PlayerObservation} from "./player_forecast_adapter.ts";
export type DuelInput={history:PlayerObservation[];baseline:ScoringBaseline};
export function playerDuel(inputs:DuelInput[],now:number){
 if(!Number.isFinite(now)||inputs.length<2||inputs.length>60)return null;
 const latest=inputs.map(x=>x.history.at(-1));
 if(latest.some(x=>!x)||new Set(latest.map(x=>x!.game_id)).size!==1||new Set(latest.map(x=>x!.player_id)).size!==inputs.length||new Set(latest.map(x=>x!.team_id)).size!==2)return null;
 const candidates=inputs.flatMap(({history,baseline})=>{
 const s=history.at(-1)!;
 if(!baseline||baseline.points_per_game<20||s.period>3||now-s.at>45||s.at>now)return [];
 const target=Math.ceil(Math.max(baseline.points_per_game+8,baseline.points_per_game*1.4));
 if(s.points>=target)return [];
 const p=scoringAcceleration(history,baseline,now)||sustainedScoring(history,baseline,now);
 if(!p||p.projected_points<target)return [];
 return [{player_id:s.player_id,team_id:s.team_id,observed_at:s.at,period:s.period,points:s.points,target,projected_points:p.projected_points,baseline_points:baseline.points_per_game,model:p.model}];
 });
 const pairs=candidates.flatMap((a,i)=>candidates.slice(i+1).filter(b=>a.team_id!==b.team_id&&a.period===b.period&&Math.abs(a.observed_at-b.observed_at)<=15).map(b=>({players:[a,b].sort((x,y)=>x.player_id-y.player_id),strength:Math.min(a.projected_points/a.target,b.projected_points/b.target)})));
 pairs.sort((a,b)=>b.strength-a.strength||a.players[0].player_id-b.players[0].player_id||a.players[1].player_id-b.players[1].player_id);
 if(!pairs.length)return null;
 return {game_id:latest[0]!.game_id,observed_at:now,players:pairs[0].players,signal:"opposing_scoring_duel",model:"player-duel-v1",visibility:"private",calibrated:false};
}

export function highScoringDuel(inputs:DuelInput[],now:number){
 if(!Number.isFinite(now)||inputs.length<2||inputs.length>60)return null;
 const latest=inputs.map(x=>x.history.at(-1));
 if(latest.some(x=>!x)||new Set(latest.map(x=>x!.game_id)).size!==1||new Set(latest.map(x=>x!.player_id)).size!==inputs.length||new Set(latest.map(x=>x!.team_id)).size!==2)return null;
 const candidates=inputs.flatMap(({history:h,baseline:b})=>{
 const s=h.at(-1)!;
 if(!b||!Number.isFinite(b.points_per_game)||b.points_per_game<20||!Number.isFinite(b.minutes_per_game)||b.minutes_per_game<10||b.minutes_per_game>48||!Number.isSafeInteger(b.games)||b.games<10||h.length<3||h.length>128||s.period>3||s.minutes<10||s.points>=30||now<s.at||now-s.at>45)return [];
 for(let i=0;i<h.length;i++){const x=h[i],p=h[i-1];if(x.game_id!==s.game_id||x.player_id!==s.player_id||x.team_id!==s.team_id||![x.at,x.minutes,x.points,x.period].every(Number.isFinite)||x.minutes<0||x.minutes>48||!Number.isSafeInteger(x.points)||x.points<0||!Number.isInteger(x.period)||x.period<1||x.period>3||p&&(x.at<=p.at||x.at-p.at>120||x.minutes<p.minutes||x.points<p.points||x.period<p.period||x.period-p.period>1))return [];}
 const remaining=b.minutes_per_game-s.minutes,normal=b.points_per_game/b.minutes_per_game,overall=s.points/s.minutes;
 const recent=h.filter(x=>s.at-x.at<=480&&s.minutes-x.minutes<=5),first=recent[0];
 if(remaining<3||recent.length<3||s.minutes-first.minutes<2||s.points<=first.points)return [];
 const projected=s.points+remaining*(0.6*normal+0.4*Math.min(overall,normal*3));
 if(projected<30)return [];
 return [{player_id:s.player_id,team_id:s.team_id,observed_at:s.at,period:s.period,points:s.points,target:30,projected_points:Math.round(projected*10)/10,baseline_points:b.points_per_game,model:"player-duel-30-projection-v1"}];
 });
 const pairs=candidates.flatMap((a,i)=>candidates.slice(i+1).filter(b=>a.team_id!==b.team_id&&a.period===b.period&&Math.abs(a.observed_at-b.observed_at)<=15).map(b=>({players:[a,b].sort((x,y)=>x.player_id-y.player_id),strength:Math.min(a.projected_points,b.projected_points)})));
 pairs.sort((a,b)=>b.strength-a.strength||a.players[0].player_id-b.players[0].player_id||a.players[1].player_id-b.players[1].player_id);
 if(!pairs.length)return null;
 return {game_id:latest[0]!.game_id,observed_at:now,players:pairs[0].players,signal:"opposing_30_point_duel",model:"player-duel-30-v1",visibility:"private",calibrated:false};
}

export function competitiveDuel(inputs:DuelInput[],now:number,score:unknown){
 if(!score||typeof score!=="object")return null;
 const s=score as Record<string,unknown>,home=s.home_score,away=s.away_score;
 if(typeof home!=="number"||typeof away!=="number"||!Number.isSafeInteger(home)||!Number.isSafeInteger(away)||home<0||away<0||Math.abs(home-away)>8)return null;
 if(inputs.some(x=>x.history.at(-1)?.period!==3))return null;
 const duel=highScoringDuel(inputs,now);
 return duel?{...duel,signal:"competitive_30_point_duel",model:"player-duel-competitive-v1",margin:Math.abs(home-away)}:null;
}
