// Offline-only replay of normalized archived baseline rankings. No network or provider access.
import {momentum,type History,type Row,type MomentumPolicy} from "./momentum.ts";
import {clock} from "./index.ts";
export type Snapshot={observed_at:string;rankings:Row[]};
export function replay(samples:Snapshot[],policy?:Readonly<MomentumPolicy>){
 let history:History={},previous=-Infinity,observations=0,boosted=0,overlap=0,topChanges=0,surges=0,comebacks=0,unparsed=0;
 const events:{at:string;game_id:number;matchup:string;clock:string;base:number;enhanced:number;bonus:number;reasons:string[]}[]=[];
 if(!Array.isArray(samples)||!samples.length)throw Error("empty archive");
 for(const s of samples){
  const at=Date.parse(s.observed_at)/1000;
  if(!Number.isFinite(at)||at<=previous||!Array.isArray(s.rankings))throw Error("invalid chronological archive");
  const ids=new Set<number>();
  for(const r of s.rankings){
   if(!Number.isSafeInteger(r.game_id)||r.game_id<=0||ids.has(r.game_id)||!Number.isFinite(r.score)||r.score<0||r.score>100||!Number.isInteger(r.period)||r.period<1||!Number.isSafeInteger(r.home_score)||r.home_score<0||!Number.isSafeInteger(r.away_score)||r.away_score<0||typeof r.matchup!=="string"||!Array.isArray(r.reasons)||r.reasons.some(x=>typeof x!=="string")||typeof r.critical!=="boolean")throw Error("invalid baseline row");
   ids.add(r.game_id);
   if(r.reasons.some(v=>/scoring surge|erased most of|unanswered points|lead changes/i.test(v)))throw Error("expected baseline, not enhanced rankings");
   if(clock(r.clock)===null)unparsed++;
  }
  if(at-previous>45)history={};
  previous=at;
  const baseline=[...s.rankings].sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
  const out=momentum(s.rankings,history,at,clock,policy);
  history=out.history;
  observations+=s.rankings.length;
  if(baseline.length>=2){overlap++;if(baseline[0].game_id!==out.rankings[0].game_id)topChanges++;}
  for(const r of out.rankings){
   if(!r.momentum_bonus)continue;
   boosted++;
   const original=baseline.find(x=>x.game_id===r.game_id)!;
   const reasons=r.reasons.slice(original.reasons.length);
   if(reasons.some(v=>v.includes("scoring surge")))surges++;
   if(reasons.some(v=>v.includes("erased most")))comebacks++;
   events.push({at:s.observed_at,game_id:r.game_id,matchup:r.matchup,clock:r.clock,base:r.base_score,enhanced:r.score,bonus:r.momentum_bonus,reasons});
  }
 }
 return {snapshots:samples.length,observations,boosted,overlap,topChanges,surges,comebacks,unparsed,events};
}
