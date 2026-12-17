// Pure selection policy. Every selected request still requires shared admission.
import type {Row} from "./momentum.ts";
export function selectPlays(rows:Row[],last:Record<string,number>,now:number,remaining:number,allowance:number=0){
 if(!Number.isFinite(now)||!Number.isFinite(remaining)||remaining<=1000||!Number.isSafeInteger(allowance)||allowance<=0)return [];
 const seen=new Set<number>();
 const candidates=rows.filter(r=>Number.isSafeInteger(r.game_id)&&r.game_id>0&&Number.isFinite(r.score)&&r.score>=0&&r.score<=100&&Number.isInteger(r.period)&&r.period>=1&&Number.isFinite(r.home_score)&&Number.isFinite(r.away_score)).sort((a,b)=>a.game_id-b.game_id).filter(r=>{if(seen.has(r.game_id))return false;seen.add(r.game_id);return true;});
 const ranked=candidates.map(r=>{
  const margin=Math.abs(r.home_score-r.away_score);
  const priority=r.critical?3:r.period>=4&&margin<=8?2:r.score>=65||margin<=10?1:0;
  const interval=(priority===3?10:priority===2?20:priority===1?30:90)*(remaining<5000?2:1);
  const prev=last[String(r.game_id)];
  const age=Number.isFinite(prev)&&prev<=now?now-prev:Infinity;
  return {game_id:r.game_id,priority,interval,age};
 }).filter(r=>r.age>=r.interval);
 // A reserved exploration slot prevents permanently ignoring lower-rated games.
 const order=(a:typeof ranked[number],b:typeof ranked[number])=>b.priority-a.priority||((b.age/b.interval)-(a.age/a.interval))||a.game_id-b.game_id;
 const exploration=ranked.filter(r=>r.age>=90&&r.priority<2).sort((a,b)=>b.age-a.age||a.game_id-b.game_id)[0];
 const chosen=ranked.filter(r=>r.game_id!==exploration?.game_id).sort(order).slice(0,exploration?2:3);
 // The hosted collector requests one game at a time; reserving the last slot
 // never actually served exploration. Put overdue games first for that caller.
 if(exploration){if(allowance===1)chosen.unshift(exploration);else chosen.push(exploration);}
 return chosen.slice(0,allowance).map(({game_id,interval,priority})=>({game_id,interval,priority}));
}
