import {collectShadowHealth} from "./shadow_health.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
// Private monitor attachment point. Does not dispatch, collect provider data,
// change public rankings, or send external notifications.
export async function predictiveMonitoringCheck(db:ShadowDatabase,input:{enabled:boolean;version:string;now:number}){
 if(input.enabled!==true)return {component:"predictive_shadow",status:"disabled" as const,activationReady:false};
 try{
  const result=await collectShadowHealth(db,input);
  if(result.status==="disabled")return {component:"predictive_shadow",status:"disabled" as const,activationReady:false};
  const r=result.report;
  return {component:"predictive_shadow",status:"ok" as const,modelStatus:result.status,checkedAt:input.now,modelVersion:input.version,alerts:result.alerts,events:result.events,precision:r.precision,conservativeRecall:r.conservativeRecall,sampledLeadUpperBound:r.meanSampledLeadUpperBound,unresolvedGames:r.unresolvedGames,partialGames:r.partialGames,issues:result.issues,activationReady:false};
 }catch{
  return {component:"predictive_shadow",status:"error" as const,code:"predictive_report_unavailable",activationReady:false};
 }
}
