// Pure prospective 50-point evaluation. No external calls or public score changes.
// Final inputs must come from a separately validated completed-game box score.
// Missing final data is unresolved; partial observation coverage cannot establish a miss.
import {achievements,PERSISTENT} from "./achievements.ts";
import type {History} from "./player_collection.ts";
import type {Row} from "./momentum.ts";
export type Tier="watch"|"high-confidence pursuit"|"imminent";
export type Observation={game_id:number;player_id:number;observed_at:number;elapsed:number;points:number;tier:Tier|null};
export type FinalGame={game_id:number;observed_at:number;completed:true;coverage:"complete"|"partial";players:{player_id:number;points:number}[]};
function elapsed(row:Row):number|null{
 const raw=String(row.clock).replace(/^\s*Q[1-4]\s+/i,"").trim();
 const m=raw.match(/^(\d{0,2}):(\d{2}(?:\.\d+)?)$/)||raw.match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
 if(!m||!Number.isInteger(row.period)||row.period<1||Number(m[2])>=60)return null;
 const remaining=Number(m[1]||0)+Number(m[2])/60;
 if(remaining<0||remaining>(row.period<=4?12:5))return null;
 return (row.period<=4?row.period*12:48+(row.period-4)*5)-remaining;
}
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function capture50PointObservations(rows:readonly Row[],history:History,now:number):Observation[]{
 if(!Number.isFinite(now))return [];
 const output:Observation[]=[];
 for(const row of rows){
  const pair=history?.[String(row.game_id)],c=pair?.current,t=elapsed(row);
  if(!c||c.game_id!==row.game_id||c.period!==row.period||c.home_score!==row.home_score||c.away_score!==row.away_score||t===null||!Number.isFinite(c.observed_at)||now<c.observed_at||now-c.observed_at>30)continue;
  if(new Set(c.players.map(p=>p.player_id)).size!==c.players.length||new Set(c.players.map(p=>p.name)).size!==c.players.length)continue;
  const result=achievements(row,c,pair.previous,now,PERSISTENT,Array.isArray(pair.recent)?pair.recent:[]);
  for(const p of c.players){
   if(!integer(p.player_id)||!p.player_id||!integer(p.pts))continue;
   const prefix=p.name+": ";
   const labels=result.achievement_reasons.filter(r=>r.startsWith(prefix)).flatMap(r=>r.slice(prefix.length).split(" · "));
   const tier:Tier|null=p.pts>=50?null:labels.includes("50-point game imminent")?"imminent":labels.includes("50-point game high-confidence pursuit")?"high-confidence pursuit":labels.includes("50-point game watch")?"watch":null;
   output.push({game_id:row.game_id,player_id:p.player_id,observed_at:c.observed_at,elapsed:t,points:p.pts,tier});
  }
 }
 return output;
}
export function evaluate50PointGame(gameId:number,observations:readonly Observation[],final:FinalGame|null){
 if(!final)return {status:"unresolved" as const,results:[]};
 if(final.completed!==true||final.game_id!==gameId||!Number.isFinite(final.observed_at)||!["complete","partial"].includes(final.coverage)||!final.players.length||new Set(final.players.map(p=>p.player_id)).size!==final.players.length||final.players.some(p=>!integer(p.player_id)||!p.player_id||!integer(p.points)))throw Error("invalid final game");
 const players=new Map(final.players.map(p=>[p.player_id,p]));
 const grouped=new Map<number,Observation[]>();
 for(const o of observations){
  if(o.game_id!==gameId||!players.has(o.player_id)||!Number.isFinite(o.observed_at)||o.observed_at>final.observed_at||!Number.isFinite(o.elapsed)||o.elapsed<0||!integer(o.points)||o.points>players.get(o.player_id)!.points||![null,"watch","high-confidence pursuit","imminent"].includes(o.tier)||o.tier!==null&&o.points>=50)throw Error("invalid observation");
  const list=grouped.get(o.player_id)||[];
  const previous=list.at(-1);
  if(previous&&(o.observed_at<previous.observed_at||o.elapsed<previous.elapsed||o.points<previous.points))throw Error("nonmonotone observation");
  if(previous&&o.observed_at===previous.observed_at){
   if(JSON.stringify(previous)!==JSON.stringify(o))throw Error("conflicting duplicate observation");
   continue;
  }
  list.push(o);grouped.set(o.player_id,list);
 }
 const results=final.players.map(p=>{
  const list=grouped.get(p.player_id)||[],first=list.find(o=>o.tier!==null),cross=list.find(o=>o.points>=50),achieved=p.points>=50;
  const outcome=first?(achieved?"hit":"false_alarm"):achieved?(final.coverage==="complete"&&list.length?"missed":"unobserved"):"no_alert";
  // A sampled crossing is an upper bound on game-clock lead time, not the exact scoring moment.
  const observedLeadMinutes=first&&cross&&cross.observed_at>=first.observed_at&&cross.elapsed>=first.elapsed?cross.elapsed-first.elapsed:null;
  return {player_id:p.player_id,final_points:p.points,outcome,first_alert:first??null,observed_lead_minutes:observedLeadMinutes};
 });
 return {status:"resolved" as const,coverage:final.coverage,results};
}
