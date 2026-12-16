import pg from "npm:pg@8.16.3";
import {handlePrivateMonitorRequest} from "./shadow_monitor_handler.ts";
import {postgresShadowDatabase,type PgPool} from "./shadow_postgres.ts";
import {postgresMonitorLedger} from "./shadow_monitor_ledger.ts";
import {runPredictiveMonitorTick} from "./shadow_monitor_tick.ts";
import {maintainMonitorLedger,MONITOR_RETENTION_SECONDS} from "./shadow_monitor_maintenance.ts";
function check(v:boolean,label:string){if(!v)throw Error(label);}
Deno.test("monitor ledger enforces slots, concurrent claims and fenced completion",async()=>{
 const raw=new pg.Pool({host:"127.0.0.1",port:5432,user:"postgres",password:"ci-only-password",database:"shadow_test",max:4});
 const pool:PgPool={async connect(){const c=await raw.connect();try{await c.query("SET ROLE service_role");}catch(e){c.release(true);throw e;}return {async query<T>(sql:string,params?:readonly unknown[]){const r=await c.query(sql,params?[...params]:[]);return {rows:r.rows as T[]};},release(){c.release();}};}};
 const db=postgresShadowDatabase(pool),ledger=postgresMonitorLedger(pool);
 const input={enabled:true,version:"monitor-ci",now:601};
 try{
  const admin=new pg.Client({host:"127.0.0.1",port:5432,user:"postgres",password:"ci-only-password",database:"shadow_test"});
  await admin.connect();
  try{
   const identity=await admin.query("SELECT current_database() AS name");
   check(identity.rows[0].name==="shadow_test","disposable database only");
   await admin.query(await Deno.readTextFile(new URL("./private_monitor_ledger_proposal.sql",import.meta.url)));
   const grants=await admin.query("SELECT has_table_privilege('anon','hooptensity_predictive_private.monitor_runs','SELECT') AS anon_access,has_table_privilege('authenticated','hooptensity_predictive_private.monitor_runs','SELECT') AS authenticated_access");
   check(!grants.rows[0].anon_access&&!grants.rows[0].authenticated_access,"private ledger grants");
  }finally{await admin.end();}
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
  const now=Math.floor(Date.now()/1000);
  const abandonedToken=await ledger.claim(input.version,1500);
  check(abandonedToken!==null,"abandoned claim");
  const fixture=await pool.connect();try{
   await fixture.query("UPDATE hooptensity_predictive_private.monitor_runs SET claimed_at=to_timestamp($1) WHERE model_version=$2 AND slot=1500",[now-901,input.version]);
   await fixture.query("UPDATE hooptensity_predictive_private.monitor_runs SET claimed_at=to_timestamp($1),finished_at=to_timestamp($2) WHERE model_version=$3 AND slot=600",[now-MONITOR_RETENTION_SECONDS-2,now-MONITOR_RETENTION_SECONDS-1,input.version]);
   await fixture.query("UPDATE hooptensity_predictive_private.monitor_runs SET claimed_at=to_timestamp($1),finished_at=to_timestamp($2) WHERE model_version=$3 AND slot=900",[now-MONITOR_RETENTION_SECONDS-1,now-MONITOR_RETENTION_SECONDS,input.version]);
  }finally{fixture.release();}
  const maintenance=await maintainMonitorLedger(pool,now,1);
  check(maintenance.abandoned===1&&maintenance.deleted===1,"abandon and expire");
  rejected=false;try{await ledger.finish(input.version,1500,abandonedToken!,report);}catch{rejected=true;}
  check(rejected,"abandoned worker fenced");
  check(await ledger.claim(input.version,1500)===null,"abandoned slot cannot replay");
  const after=await maintainMonitorLedger(pool,now,10);
  check(after.abandoned===0&&after.deleted===0,"strict cutoff and repeat safety");
  const secret="ci-only-monitor-secret-0123456789";
  const config={secret,enabled:true,version:"monitor-handler-ci"};
  const req=(method="POST",key=secret)=>new Request("https://test.invalid/monitor",{method,headers:{"x-predictive-monitor-secret":key},...(method==="POST"?{body:JSON.stringify({enabled:false,version:"untrusted",now:0})}:{})});
  const forbiddenPool:PgPool={async connect(){throw Error("unexpected database access");}};
  check((await handlePrivateMonitorRequest(req("GET"),forbiddenPool,config)).status===405,"method rejection");
  check((await handlePrivateMonitorRequest(req("POST","wrong"),forbiddenPool,config)).status===401,"secret rejection");
  check((await handlePrivateMonitorRequest(req(),forbiddenPool,{...config,secret:"short"})).status===503,"invalid configuration");
  const disabled=await handlePrivateMonitorRequest(req(),forbiddenPool,{...config,enabled:false});
  check(disabled.status===200&&(await disabled.json()).status==="disabled","disabled before database");
  const first=await handlePrivateMonitorRequest(req(),pool,config,()=>now);
  check(first.status===200&&first.headers.get("cache-control")==="no-store","authenticated service response");
  const body=await first.json();
  check(body.status==="recorded"&&body.tick.reportStatus==="ok","service records report");
  const second=await handlePrivateMonitorRequest(req(),pool,config,()=>now);
  check(second.status===200&&(await second.json()).tick.status==="duplicate","idempotent service");
  const dbFailure=await handlePrivateMonitorRequest(req(),forbiddenPool,config,()=>now);
  check(dbFailure.status===503&&!(await dbFailure.text()).includes("unexpected database access"),"sanitized database failure");
  const proof=await pool.connect();try{
   const records=await proof.query<{model_version:string;slot:string}>("SELECT model_version,slot FROM hooptensity_predictive_private.monitor_runs WHERE model_version IN ($1,$2)",[config.version,"untrusted"]);
   check(records.rows.length===1&&records.rows[0].model_version===config.version&&Number(records.rows[0].slot)===Math.floor(now/300)*300,"trusted configuration and single durable slot");
  }finally{proof.release();}
 }finally{await raw.end();}
});
