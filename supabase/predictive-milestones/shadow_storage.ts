import {evaluate50PointGame,type Observation,type FinalGame} from "./shadow_outcomes.ts";
export const MAX_OBSERVATIONS=100000;
export const RETENTION_SECONDS=30*86400;
export type ShadowStore={observations:Observation[];finals:FinalGame[]};
export function mergeShadowStore(store:ShadowStore,incoming:readonly Observation[],finals:readonly FinalGame[],now:number):ShadowStore{
 if(!Number.isFinite(now))throw Error("invalid current time");
 const cutoff=now-RETENTION_SECONDS;
 const observations=new Map<string,Observation>();
 for(const o of [...store.observations,...incoming]){
  if(!Number.isFinite(o.observed_at)||o.observed_at>now)throw Error("invalid timestamp");
  if(o.observed_at<cutoff)continue;
  const key=JSON.stringify([o.game_id,o.player_id,o.observed_at]);
  const prior=observations.get(key);
  if(prior&&(prior.elapsed!==o.elapsed||prior.points!==o.points||prior.tier!==o.tier))throw Error("conflicting observation");
  observations.set(key,{...o});
 }
 if(observations.size>MAX_OBSERVATIONS)throw Error("shadow observation capacity exceeded");
 const completed=new Map<number,FinalGame>();
 for(const f of [...store.finals,...finals]){
  if(!Number.isFinite(f.observed_at)||f.observed_at>now)throw Error("invalid final timestamp");
  if(f.observed_at<cutoff)continue;
  const normalized:FinalGame={game_id:f.game_id,observed_at:f.observed_at,completed:f.completed,coverage:f.coverage,players:[...f.players].sort((a,b)=>a.player_id-b.player_id).map(p=>({player_id:p.player_id,points:p.points}))};
  const prior=completed.get(f.game_id);
  if(prior&&JSON.stringify(prior)!==JSON.stringify(normalized))throw Error("conflicting final");
  completed.set(f.game_id,normalized);
 }
 if(completed.size>10000)throw Error("shadow final capacity exceeded");
 const ordered=[...observations.values()].sort((a,b)=>a.observed_at-b.observed_at||a.game_id-b.game_id||a.player_id-b.player_id);
 const grouped=new Map<number,Observation[]>();
 for(const o of ordered){const list=grouped.get(o.game_id)||[];list.push(o);grouped.set(o.game_id,list);}
 for(const f of completed.values())evaluate50PointGame(f.game_id,grouped.get(f.game_id)||[],f);
 return {observations:ordered,finals:[...completed.values()].sort((a,b)=>a.game_id-b.game_id)};
}
