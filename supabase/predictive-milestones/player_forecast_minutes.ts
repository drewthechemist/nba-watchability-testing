import type {PlayerObservation} from "./player_forecast_adapter.ts";
import type {ScoringBaseline} from "./player_forecast_acceleration.ts";
// No exact game clock is present in the archived player box. Quarter midpoint is a proxy, not observed elapsed time.
export function adaptiveMinutes(s:PlayerObservation,b:ScoringBaseline,score:unknown){
 if(!s||!b||!Number.isFinite(s.minutes)||s.minutes<8||!Number.isInteger(s.period)||s.period<2||s.period>3||s.minutes>s.period*12||!Number.isFinite(b.minutes_per_game)||b.minutes_per_game<10||b.minutes_per_game>48||!Number.isSafeInteger(b.games)||b.games<10)return null;
 if(!score||typeof score!=="object")return null;
 const x=score as Record<string,unknown>,home=x.home_score,away=x.away_score;
 if(typeof home!=="number"||typeof away!=="number"||!Number.isSafeInteger(home)||!Number.isSafeInteger(away)||home<0||away<0)return null;
 const margin=Math.abs(home-away),earliest=Math.max(s.minutes,(s.period-1)*12),latest=s.period*12;
 const elapsed=(earliest+latest)/2,cap=Math.min(48-s.minutes,48-earliest);
 const historical=Math.min(cap,Math.max(0,b.minutes_per_game-s.minutes));
 const pace=Math.min(cap,s.minutes/elapsed*(48-elapsed));
 const unadjusted=0.75*historical+0.25*pace;
 // Provisional, predeclared research adjustment for large third-quarter margins.
 const factor=s.period===3?(margin>=25?0.65:margin>=18?0.85:1):1;
 const remaining=Math.max(0,Math.min(cap,unadjusted*factor));
 return {remaining_minutes:remaining,projected_minutes:s.minutes+remaining,historical_projected_minutes:s.minutes+historical,margin,period:s.period,elapsed_proxy_minutes:elapsed,model:"adaptive-minutes-v1",visibility:"private",calibrated:false};
}
