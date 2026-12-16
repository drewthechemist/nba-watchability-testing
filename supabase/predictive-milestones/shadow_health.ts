import {readShadowReport} from "./shadow_pipeline.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
type Report=Awaited<ReturnType<typeof readShadowReport>>;
export function assessShadowHealth(r:Report){
 const alerts=r.hits+r.falseAlarms,events=r.hits+r.misses+r.unobserved;
 const sufficient=alerts>=30&&events>=20&&r.sampledLeadCount>=10;
 const issues:string[]=[];
 if(sufficient){
  if(r.precision===null||r.precision<0.6)issues.push("precision_below_target");
  if(r.conservativeRecall===null||r.conservativeRecall<0.85)issues.push("recall_below_target");
  if(r.meanSampledLeadUpperBound===null||r.meanSampledLeadUpperBound<5)issues.push("sampled_lead_below_target");
 }
 const status:"below_target"|"provisional_target_met"|"insufficient_sample"=sufficient?(issues.length?"below_target":"provisional_target_met"):"insufficient_sample";
 return {status,alerts,events,issues,report:r,activationReady:false as const};
}
export async function collectShadowHealth(db:ShadowDatabase,input:{enabled:boolean;version:string;now:number}){
 if(input.enabled!==true)return {status:"disabled" as const};
 return assessShadowHealth(await readShadowReport(db,input.version,input.now));
}
