import type {PlayerObservation} from "./player_forecast_adapter.ts";
import type {AllAroundBaseline} from "./player_forecast_triple_double.ts";
export type Category="rebounds"|"assists";
export function categoryTarget(b:AllAroundBaseline,category:Category){
 const avg=category==="rebounds"?b.rebounds_per_game:b.assists_per_game;
 return Math.ceil(Math.max(avg+4,avg*1.5));
}
export function categoryForecast(rows:PlayerObservation[],b:AllAroundBaseline,now:number,category:Category){
 if(!b||!["rebounds","assists"].includes(category)||!Number.isFinite(now)||!Number.isSafeInteger(b.games)||b.games<10||!Number.isFinite(b.minutes_per_game)||b.minutes_per_game<10||b.minutes_per_game>48||rows.length<3||rows.length>128)return null;
 const avg=category==="rebounds"?b.rebounds_per_game:b.assists_per_game;
 if(!Number.isFinite(avg)||avg<3)return null;
 const s=rows.at(-1)!;
 if(!s||s.period>3||s.minutes<10||now<s.at||now-s.at>45)return null;
 for(let i=0;i<rows.length;i++){
 const x=rows[i],p=rows[i-1];
 if(!x||x.game_id!==s.game_id||x.player_id!==s.player_id||x.team_id!==s.team_id||![x.at,x.minutes,x[category],x.period].every(Number.isFinite)||x.minutes<0||x.minutes>48||!Number.isSafeInteger(x[category])||x[category]<0||!Number.isInteger(x.period)||x.period<1||x.period>3||p&&(x.at<=p.at||x.at-p.at>120||x.minutes<p.minutes||x[category]<p[category]||x.period<p.period||x.period-p.period>1))return null;
 }
 const target=categoryTarget(b,category),remaining=b.minutes_per_game-s.minutes,normal=avg/b.minutes_per_game;
 if(s[category]>=target||remaining<3||s[category]/s.minutes<1.25*normal)return null;
 const recent=rows.filter(x=>s.at-x.at<=480&&s.minutes-x.minutes<=5),first=recent[0];
 if(recent.length<3||s.minutes-first.minutes<2||s[category]-first[category]<1)return null;
 const projection=s[category]+remaining*(0.6*normal+0.4*Math.min(s[category]/s.minutes,3*normal));
 if(projection<target)return null;
 return {game_id:s.game_id,player_id:s.player_id,observed_at:s.at,category,current:s[category],target,projected:Math.round(projection*10)/10,historical_average:avg,model:"player-category-v1",visibility:"private",calibrated:false};
}
