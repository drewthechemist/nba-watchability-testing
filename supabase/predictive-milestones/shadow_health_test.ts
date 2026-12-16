import {assessShadowHealth,collectShadowHealth} from "./shadow_health.ts";
import {summarizeShadowMetrics} from "./shadow_metrics.ts";
import type {ShadowDatabase} from "./shadow_persistence.ts";
const empty=summarizeShadowMetrics({observations:[],finals:[]},100);
const sufficient={...empty,hits:24,falseAlarms:6,misses:2,unobserved:2,precision:.8,conservativeRecall:24/28,sampledLeadCount:12,meanSampledLeadUpperBound:6};
function check(v:boolean){if(!v)throw Error("assertion failed");}
Deno.test("insufficient sample never reports readiness",()=>{
 const r=assessShadowHealth(empty);check(r.status==="insufficient_sample"&&!r.activationReady);
 for(const sample of [{...sufficient,hits:10,falseAlarms:20,misses:0,unobserved:0},{...sufficient,sampledLeadCount:9},{...sufficient,hits:20,falseAlarms:9}]){
  check(assessShadowHealth(sample).status==="insufficient_sample");
 }
});
Deno.test("sufficient sample remains provisional even when targets met",()=>{
 const r=assessShadowHealth(sufficient);check(r.status==="provisional_target_met"&&!r.activationReady&&r.issues.length===0);
});
Deno.test("below target detects precision, conservative recall and lead independently",()=>{
 const r=assessShadowHealth({...sufficient,precision:.59,conservativeRecall:.84,meanSampledLeadUpperBound:4.9});
 check(r.status==="below_target"&&r.issues.length===3&&!r.activationReady);
});
Deno.test("disabled monitoring performs no database access",async()=>{
 const db:ShadowDatabase={async transaction(){throw Error("unexpected database access");}};
 const r=await collectShadowHealth(db,{enabled:false,version:"v1",now:100});
 check(r.status==="disabled");
});
