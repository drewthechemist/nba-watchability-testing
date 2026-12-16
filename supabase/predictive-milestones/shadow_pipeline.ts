import {capture50PointObservations,type FinalGame} from "./shadow_outcomes.ts";
import {persistShadowBatch,type ShadowDatabase} from "./shadow_persistence.ts";
import {summarizeShadowMetrics,combineShadowReports} from "./shadow_metrics.ts";
import {RETENTION_SECONDS,MAX_OBSERVATIONS} from "./shadow_storage.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export async function processShadowSnapshot(db:ShadowDatabase,input:{enabled:boolean;version:string;rows:readonly Row[];history:History;finals:readonly FinalGame[];now:number}){
 if(input.enabled!==true)return {status:"disabled" as const};
 const observations=capture50PointObservations(input.rows,input.history,input.now);
 const writes=await persistShadowBatch(db,input.version,observations,input.finals,input.now,{firstCaptureWins:true});
 return {status:"persisted" as const,captured:observations.length,...writes};
}
export async function readShadowReport(db:ShadowDatabase,version:string,now:number){
 if(!version.trim()||version.length>80||!Number.isFinite(now))throw Error("invalid report input");
 return await db.transaction(async tx=>{
  const cutoff=now-RETENTION_SECONDS;
  if(!tx.reportGames||!tx.loadGames){
   const store=await tx.load(version,cutoff);
   if(store.observations.length>MAX_OBSERVATIONS||store.finals.length>10000)throw Error("report capacity exceeded");
   return summarizeShadowMetrics(store,now);
  }
  const scope=await tx.reportGames(version,cutoff,now-7*86400,now);
  const reports:ReturnType<typeof summarizeShadowMetrics>[]=[];
  for(const id of scope.gameIds){
   const store=await tx.loadGames(version,cutoff,[id]);
   if(store.observations.length>MAX_OBSERVATIONS||store.finals.length!==1||store.finals[0].game_id!==id)throw Error("incomplete game report");
   reports.push(summarizeShadowMetrics(store,now));
  }
  return combineShadowReports(reports,scope.unresolvedGames);
 });
}
