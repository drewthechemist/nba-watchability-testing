// Private shadow adapter: no network, writes, or public rating changes.
// Caller must persist bounded history and first alert/outcome records separately.
import {achievements,PERSISTENT,BASELINE} from "./achievements.ts";
import type {Row} from "./momentum.ts";
import type {Sample,History} from "./player_collection.ts";
export type ShadowHistory=Record<string,Sample[]>;
export type ShadowAlert={policy:"baseline"|"persistent",game_id:number,player_id:number,target:50,observed_at:number,period:number,clock:string,points:number,tier:string};
const stats=(p:Sample["players"][number])=>[p.pts,p.reb,p.ast,p.stl,p.blk,p.fg3m];
function valid(s:Sample|undefined,row:Row,now:number):s is Sample{
 return !!s&&s.game_id===row.game_id&&Number.isFinite(s.observed_at)&&s.observed_at<=now&&now-s.observed_at<=90&&Number.isInteger(s.period)&&s.period>=1&&s.period<=row.period&&[s.home_score,s.away_score].every(x=>Number.isSafeInteger(x)&&x>=0)&&s.home_score<=row.home_score&&s.away_score<=row.away_score&&Array.isArray(s.players)&&s.players.length>0&&s.players.length<=40&&new Set(s.players.map(p=>p.player_id)).size===s.players.length&&new Set(s.players.map(p=>p.name)).size===s.players.length&&s.players.every(p=>Number.isSafeInteger(p.player_id)&&p.player_id>0&&typeof p.name==="string"&&p.name.trim()&&stats(p).every(x=>Number.isSafeInteger(x)&&x>=0)&&p.fg3m*3<=p.pts);
}
function follows(a:Sample,b:Sample){
 return b.observed_at>a.observed_at&&b.period>=a.period&&b.home_score>=a.home_score&&b.away_score>=a.away_score&&a.players.every(p=>{const q=b.players.find(q=>q.player_id===p.player_id);return !!q&&q.name===p.name&&stats(q).every((v,i)=>v>=stats(p)[i]);});
}
export function shadowPredictions(rows:Row[],players:History,archive:ShadowHistory,now:number){
 const history:ShadowHistory={},alerts:ShadowAlert[]=[];
 if(!Number.isFinite(now))return {history,alerts};
 for(const row of rows){
  const key=String(row.game_id),pair=players[key],current=pair?.current;
  let prior=(archive[key]||[]).filter(s=>valid(s,row,now)).sort((a,b)=>a.observed_at-b.observed_at).slice(-16);
  if(!valid(current,row,now)||now-current.observed_at>30||current.period!==row.period||current.home_score!==row.home_score||current.away_score!==row.away_score){if(prior.length)history[key]=prior;continue;}
  if(prior.length&&prior.at(-1)!.observed_at===current.observed_at){history[key]=prior;continue;}
  const previous=pair?.previous;
  if(valid(previous,row,now)&&follows(previous,current)&&!prior.some(s=>s.observed_at===previous.observed_at))prior.push(previous);
  prior=prior.sort((a,b)=>a.observed_at-b.observed_at);
  if(prior.some((s,i)=>i>0&&!follows(prior[i-1],s))||prior.some(s=>!follows(s,current)))prior=[];
  history[key]=[...prior,current].slice(-16);
  if(row.paused||!prior.length)continue;
  const prev=prior.at(-1)!;
  for(const [name,policy] of [["baseline",BASELINE],["persistent",PERSISTENT]] as const){
   const result=achievements(row,current,prev,now,policy,prior.slice(0,-1));
   for(const p of current.players){
    if(p.pts>=50)continue;
    const reason=result.achievement_reasons.find(s=>s.startsWith(p.name+": "));
    const tier=reason?.slice(p.name.length+2).split(" · ").find(s=>/^50-point game (watch|imminent|high-confidence pursuit)$/.test(s));
    if(tier)alerts.push({policy:name,game_id:row.game_id,player_id:p.player_id,target:50,observed_at:current.observed_at,period:row.period,clock:row.clock,points:p.pts,tier});
   }
  }
 }
 return {history,alerts};
}
