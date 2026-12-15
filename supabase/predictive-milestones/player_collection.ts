// Independent, dependency-injected collection step. No production wiring yet.
// Admission is mandatory before every fetch. Only normalized observations retained.
import {normalizeBoxes} from "./box_scores.ts";
type Identity=Parameters<typeof normalizeBoxes>[1][number];
type Normalized=ReturnType<typeof normalizeBoxes>["games"][number];
export type Sample=Normalized & {observed_at:number;period:number;home_score:number;away_score:number};
export type History=Record<string,{current:Sample;previous?:Sample;recent?:Sample[]}>;
export type Dependencies={admit:()=>Promise<boolean>;fetchBoxes:()=>Promise<unknown>;now:()=>number};
export async function collectPlayerStats(games:Identity[],history:History,deps:Dependencies):Promise<{status:string;history:History}>{
 const now=deps.now();
 if(!Number.isFinite(now))return {status:"invalid clock",history:{}};
 const retained:History={};
 for(const g of games){
  const pair=history[String(g.id)];
  if(pair&&now>=pair.current.observed_at&&now-pair.current.observed_at<=30)retained[String(g.id)]=pair;
 }
 if(!games.length)return {status:"idle",history:{}};
 try{
  if(!await deps.admit())return {status:"budget denied",history:retained};
  const raw=await deps.fetchBoxes(),observed=deps.now();
  if(!Number.isFinite(observed)||observed<now||observed-now>15)return {status:"invalid timing",history:{}};
  const normalized=normalizeBoxes(raw,games);
  if(normalized.status!=="ok")return {status:"invalid response",history:{}};
  const next:History={};
  for(const b of normalized.games){
   const g=games.find(x=>x.id===b.game_id)!;
   const current={...b,observed_at:observed,period:g.period,home_score:g.home_team_score,away_score:g.visitor_team_score};
   const old=retained[String(b.game_id)]?.current;
   const previous=old&&observed>old.observed_at&&observed-old.observed_at<=45&&current.period>=old.period&&current.home_score>=old.home_score&&current.away_score>=old.away_score?old:undefined;
   const prior=retained[String(b.game_id)];
   const recent=previous?[...(Array.isArray(prior?.recent)?prior.recent:[]),...(prior?.previous?[prior.previous]:[])].filter(x=>x.game_id===b.game_id&&Number.isFinite(x.observed_at)&&x.observed_at<previous.observed_at&&observed-x.observed_at<=90&&x.period<=current.period&&x.home_score<=current.home_score&&x.away_score<=current.away_score).sort((a,b)=>a.observed_at-b.observed_at).filter((x,i,a)=>i===0||x.observed_at!==a[i-1].observed_at).slice(-18):[];
   next[String(b.game_id)]={current,previous,recent};
  }
  return {status:"ok",history:next};
 }catch{return {status:"collection failed",history:{}}}
}
