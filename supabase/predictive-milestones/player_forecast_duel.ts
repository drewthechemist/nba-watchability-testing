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
