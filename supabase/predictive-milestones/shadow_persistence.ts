import {mergeShadowStore,type ShadowStore,MAX_OBSERVATIONS,RETENTION_SECONDS} from "./shadow_storage.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";

// Trusted backend only. Implementations must serialize transactions across all
// writers, roll back on error, and never expose private storage to browsers.
export interface ShadowTransaction {
 load(version:string,cutoff:number):Promise<ShadowStore>;
 reportGames?(version:string,cutoff:number,windowStart:number,now:number):Promise<{gameIds:number[];unresolvedGames:number}>;
 loadGames?(version:string,cutoff:number,gameIds:readonly number[]):Promise<ShadowStore>;
 insertObservations(version:string,rows:readonly Observation[]):Promise<void>;
 insertFinals(rows:readonly FinalGame[]):Promise<void>;
}
export interface ShadowDatabase {
 transaction<T>(work:(tx:ShadowTransaction)=>Promise<T>):Promise<T>;
}
const key=(o:Observation)=>JSON.stringify([o.game_id,o.player_id,o.observed_at]);
export async function persistShadowBatch(db:ShadowDatabase,version:string,incoming:readonly Observation[],finals:readonly FinalGame[],now:number,options:{firstCaptureWins?:boolean}={}){
 if(typeof version!=="string"||!version.trim()||version.length>80||!Number.isFinite(now))throw Error("invalid persistence input");
 if(incoming.length>5000||finals.length>100)throw Error("batch capacity exceeded");
 return await db.transaction(async tx=>{
  const gameIds=[...new Set([...incoming,...finals].map(x=>x.game_id))];
  if(gameIds.some(id=>!Number.isSafeInteger(id)||id<=0))throw Error("invalid game identity");
  if(!gameIds.length)return {insertedObservations:0,insertedFinals:0};
  const before=tx.loadGames?await tx.loadGames(version,now-RETENTION_SECONDS,gameIds):await tx.load(version,now-RETENTION_SECONDS);
  if(before.observations.length>MAX_OBSERVATIONS||before.finals.length>10000)throw Error("stored capacity exceeded");
  // Retained source samples may be paired with later score clocks. Freeze the first captured prediction, but reject changed points.
  const existing=new Map(before.observations.map(o=>[key(o),o]));
  const accepted=incoming.filter(o=>{
   const prior=existing.get(key(o));
   if(!options.firstCaptureWins||!prior)return true;
   if(prior.points!==o.points)throw Error("conflicting source points");
   return false;
  });
  const after=mergeShadowStore(before,accepted,finals,now);
  const known=new Set(before.observations.map(key));
  const knownFinal=new Set(before.finals.map(f=>f.game_id));
  const newObservations=after.observations.filter(o=>!known.has(key(o)));
  const newFinals=after.finals.filter(f=>!knownFinal.has(f.game_id));
  if(newObservations.length)await tx.insertObservations(version,newObservations);
  if(newFinals.length)await tx.insertFinals(newFinals);
  return {insertedObservations:newObservations.length,insertedFinals:newFinals.length};
 });
}
