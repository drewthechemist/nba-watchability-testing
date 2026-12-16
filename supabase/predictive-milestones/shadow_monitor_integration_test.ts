import pg from "npm:pg@8.16.3";
import {postgresShadowDatabase,type PgPool} from "./shadow_postgres.ts";
import {postgresMonitorLedger} from "./shadow_monitor_ledger.ts";
import {runPredictiveMonitorTick} from "./shadow_monitor_tick.ts";
function check(v:boolean,label:string){if(!v)throw Error(label);}
Deno.test("monitor ledger enforces slots, concurrent claims and fenced completion",async()=>{
 const raw=new pg.Pool({host:"127.0.0.1",port:5432,user:"postgres",password:"ci-only-password",database:"shadow_test",max:4});
 const pool:PgPool={async connect(){const c=await raw.connect();try{await c.query("SET ROLE service_role");}catch(e){c.release(true);throw e;}return {async query<T>(sql:string,params?:readonly unknown[]){const r=await c.query(sql,params?[...params]:[]);return {rows:r.rows as T[]};},release(){c.release();}};}};
 const db=postgresShadowDatabase(pool),ledger=postgresMonitorLedger(pool);
 const input={enabled:true,version:"monitor-ci",now:601};
 try{
  check((await runPredictiveMonitorTick(db,ledger,{...input,enabled:false})).status==="disabled","disabled");
  const results=await Promise.all(Array.from({length:8},()=>runPredictiveMonitorTick(db,ledger,input)));
  check(results.filter(r=>r.status==="recorded").length===1,"one record");
  check(results.filter(r=>r.status==="duplicate").length===7,"seven duplicates");
  check((await runPredictiveMonitorTick(db,ledger,{...input,now:899})).status==="duplicate","same slot");
  check((await runPredictiveMonitorTick(db,ledger,{...input,now:900})).status==="recorded","next slot");
  const token=await ledger.claim(input.version,1200);check(token!==null,"claim");
  const report={component:"predictive_shadow",status:"disabled" as const,activationReady:false};
  let rejected=false;try{await ledger.finish(input.version,1200,crypto.randomUUID(),report);}catch{rejected=true;}
  check(rejected,"wrong token");
  await ledger.finish(input.version,1200,token!,report);
  rejected=false;try{await ledger.finish(input.version,1200,token!,report);}catch{rejected=true;}
  check(rejected,"double completion");
  const c=await pool.connect();try{
   const r=await c.query<{slot:string;result:{status:string;modelStatus?:string}}>("SELECT slot,result FROM hooptensity_predictive_private.monitor_runs WHERE model_version=$1 ORDER BY slot",[input.version]);
   check(r.rows.length===3&&r.rows[0].result.modelStatus==="insufficient_sample","durable report");
  }finally{c.release();}
 }finally{await raw.end();}
});
