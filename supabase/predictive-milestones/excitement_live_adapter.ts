import {rankWatches} from "./excitement_unified.ts";
import {viewingDecision} from "./excitement_decision.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
export type LiveHistory=Record<string,ExcitementSample[]>;
export function sampleLiveExcitement(rows:unknown,observed:number,now:number,previous:LiveHistory){
 const empty={history:{} as LiveHistory,watches:[],decision:null};
 if(!Array.isArray(rows)||rows.length>30||!Number.isFinite(observed)||!Number.isFinite(now)||now<observed||now-observed>30)return empty;
 const history:LiveHistory={},games=[];
 const ids=new Set<number>();
 for(const r of rows){
 if(!r||!Number.isSafeInteger(r.game_id)||r.game_id<=0||ids.has(r.game_id))return empty;
 ids.add(r.game_id);
 if(r.paused===true||typeof r.critical!=="boolean"||!Number.isFinite(r.score)||r.score<0||r.score>100||!Number.isInteger(r.period)||r.period<1||r.period>8||![r.home_score,r.away_score].every(x=>Number.isSafeInteger(x)&&x>=0)||typeof r.clock!=="string")continue;
 const m=r.clock.trim().match(/^(?:Q([1-4])\s+)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/);
 if(!m||(m[1]&&Number(m[1])!==r.period)||Number(m[3])>=60)continue;
 const left=Number(m[2])*60+Number(m[3]),length=r.period<=4?720:300;
 if(left<=0||left>length)continue;
 const elapsed=r.period<=4?r.period*720-left:2880+(r.period-4)*300-left;
 const s:ExcitementSample={game_id:r.game_id,at:observed,elapsed,rating:r.score,home:r.home_score,away:r.away_score,period:r.period,paused:false};
 let h=Array.isArray(previous[String(r.game_id)])?previous[String(r.game_id)].slice():[];
 const last=h.at(-1);
 if(last&&observed<=last.at){if(observed===last.at&&JSON.stringify(s)===JSON.stringify(last))history[String(r.game_id)]=h;continue;}
 if(last&&(observed-last.at>45||elapsed<last.elapsed||s.period!==last.period||s.home<last.home||s.away<last.away))h=[];
 history[String(r.game_id)]=[...h,s].filter(x=>observed-x.at<=300&&elapsed-x.elapsed<=180).slice(-128);
 games.push({game_id:s.game_id,rating:s.rating,observed_at:observed,critical:r.critical,paused:false});
 }
 const watches=rankWatches(Object.values(history),now);
 return {history,watches,decision:viewingDecision(games,watches,null,now)};
}
