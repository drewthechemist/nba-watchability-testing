import {predictiveMonitoringCheck} from "./shadow_monitoring.ts";
import type {ShadowDatabase,ShadowTransaction} from "./shadow_persistence.ts";
function check(v:boolean){if(!v)throw Error("assertion failed");}
Deno.test("disabled monitor never opens a transaction",async()=>{
 let calls=0;
 const db:ShadowDatabase={async transaction(){calls++;throw Error("unexpected access");}};
 const result=await predictiveMonitoringCheck(db,{enabled:false,version:"v1",now:100});
 check(result.status==="disabled"&&calls===0&&!result.activationReady);
});
Deno.test("empty data reports insufficient sample, not operational failure",async()=>{
 const db:ShadowDatabase={async transaction<T>(work:(tx:ShadowTransaction)=>Promise<T>){
  return await work({async load(){return {observations:[],finals:[]}},async insertObservations(){throw Error("unexpected write")},async insertFinals(){throw Error("unexpected write")}});
 }};
 const r=await predictiveMonitoringCheck(db,{enabled:true,version:"v1",now:100});
 check(r.status==="ok"&&r.modelStatus==="insufficient_sample"&&r.precision===null&&r.conservativeRecall===null&&!r.activationReady);
});
Deno.test("database failure is sanitized and cannot authorize activation",async()=>{
 const db:ShadowDatabase={async transaction(){throw Error("private connection details");}};
 const r=await predictiveMonitoringCheck(db,{enabled:true,version:"v1",now:100});
 check(r.status==="error"&&r.code==="predictive_report_unavailable"&&!r.activationReady);
 check(!JSON.stringify(r).includes("private connection details"));
});
