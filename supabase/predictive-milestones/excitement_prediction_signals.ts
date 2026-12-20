import {unifiedWatch} from "./excitement_unified.ts";
import {scoringAcceleration} from "./player_forecast_acceleration.ts";
import {sustainedScoring} from "./player_forecast_sustained.ts";
import {categoryForecast} from "./player_forecast_category.ts";
import {tripleDoubleForecast,type AllAroundBaseline} from "./player_forecast_triple_double.ts";
import {playerDuel,highScoringDuel,competitiveDuel} from "./player_forecast_duel.ts";
import type {PlayerObservation} from "./player_forecast_adapter.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
export type SignalKind="clutch_finish_watch"|"comeback_watch"|"rising_excitement"|"exceptional_scoring"|"exceptional_rebounds"|"exceptional_assists"|"triple_double"|"high_scoring_triple_double"|"opposing_scoring_duel"|"opposing_30_point_duel"|"competitive_30_point_duel";
export type PredictionSignal={game_id:number;observed_at:number;kind:SignalKind;player_ids:number[];model:string;horizon_seconds:number|null;horizon_basis:"game_clock"|"final_statline";visibility:"private";calibrated:false};
export type PlayerHistory={history:PlayerObservation[];baseline:AllAroundBaseline};
export function collectPredictionSignals(game:ExcitementSample[],players:PlayerHistory[],score:unknown,now:number):PredictionSignal[]{
 const last=game.at(-1);
 if(!last||!Number.isFinite(now)||now<last.at||now-last.at>30||last.paused||!Number.isSafeInteger(last.game_id)||last.game_id<=0)return [];
 const result:PredictionSignal[]=[];
 const add=(kind:SignalKind,model:string,at:number,ids:number[],horizon:number|null)=>{
 if(!Number.isFinite(at)||at>now||now-at>30||Math.abs(last.at-at)>15)return;
 result.push({game_id:last.game_id,observed_at:at,kind,player_ids:ids.slice().sort((a,b)=>a-b),model,horizon_seconds:horizon,horizon_basis:horizon===null?"final_statline":"game_clock",visibility:"private",calibrated:false});
 };
 const w=unifiedWatch(game,now);
 if(w)for(const s of w.signals)add(s.signal as SignalKind,s.model,s.observed_at,[],s.horizon_seconds);
 const valid=players.filter(x=>{const s=x.history.at(-1);return s&&s.game_id===last.game_id&&s.period===last.period&&Number.isSafeInteger(s.player_id)&&s.player_id>0&&Number.isSafeInteger(s.team_id)&&s.team_id>0&&Math.abs(last.at-s.at)<=15&&now>=s.at&&now-s.at<=30;});
 const counts=new Map<number,number>();for(const x of valid){const id=x.history.at(-1)!.player_id;counts.set(id,(counts.get(id)||0)+1);}
 const unique=valid.filter(x=>counts.get(x.history.at(-1)!.player_id)===1);
 for(const {history:h,baseline:b} of unique){
 const s=h.at(-1)!;
 const p=scoringAcceleration(h,b,now)||sustainedScoring(h,b,now);
 const target=Math.ceil(Math.max(b.points_per_game+8,b.points_per_game*1.4));
 if(p&&s.points<target)add("exceptional_scoring",p.model,p.observed_at,[p.player_id],null);
 for(const category of ["rebounds","assists"] as const){const p=categoryForecast(h,b,now,category);if(p)add(category==="rebounds"?"exceptional_rebounds":"exceptional_assists",p.model,p.observed_at,[p.player_id],null);}
 const triple=tripleDoubleForecast(h,b,now,25)||tripleDoubleForecast(h,b,now,10);
 if(triple)add(triple.points_target===25?"high_scoring_triple_double":"triple_double",triple.model,triple.observed_at,[triple.player_id],null);
 }
 const duel=competitiveDuel(unique,now,score)||playerDuel(unique,now)||highScoringDuel(unique,now);
 if(duel)add(duel.signal as SignalKind,duel.model,Math.min(...duel.players.map(p=>p.observed_at)),duel.players.map(p=>p.player_id),null);
 return result;
}
