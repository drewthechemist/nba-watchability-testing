import {capture50PointObservations,type FinalGame} from "./shadow_outcomes.ts";
import {persistShadowBatch,type ShadowDatabase} from "./shadow_persistence.ts";
import {summarizeShadowMetrics} from "./shadow_metrics.ts";
import {RETENTION_SECONDS} from "./shadow_storage.ts";
import type {Row} from "./momentum.ts";
import type {History} from "./player_collection.ts";
export async function processShadowSnapshot(db:ShadowDatabase,input:{enabled:boolean;version:string;rows:readonly Row[];history:History;finals:readonly FinalGame[];now:number}){
 if(input.enabled!==true)return {status:"disabled" as const};
 const observations=capture50PointObservations(input.rows,input.history,input.now);
 const writes=await persistShadowBatch(db,input.version,observations,input.finals,input.now);
 return {status:"persisted" as const,captured:observations.length,...writes};
}
export async function readShadowReport(db:ShadowDatabase,version:string,now:number){
 if(!version.trim()||version.length>80||!Number.isFinite(now))throw Error("invalid report input");
 return await db.transaction(async tx=>summarizeShadowMetrics(await tx.load(version,now-RETENTION_SECONDS),now));
}
