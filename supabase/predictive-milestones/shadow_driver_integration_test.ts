import "./shadow_monitor_integration_test.ts";
import pg from "npm:pg@8.16.3";
import {postgresShadowDatabase,type PgPool} from "./shadow_postgres.ts";
import {persistShadowBatch} from "./shadow_persistence.ts";
import {readShadowReport} from "./shadow_pipeline.ts";
import {pruneShadowStorage} from "./shadow_retention.ts";
import {RETENTION_SECONDS} from "./shadow_storage.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
function check(v:boolean,label:string){if(!v)throw Error(label);}
Deno.test("real driver concurrent replay, reporting and retention",async()=>{
 const raw=new pg.Pool({host:"127.0.0.1",port:5432,user:"postgres",password:"ci-only-password",database:"shadow_test",max:3});
 const pool:PgPool={async connect(){const c=await raw.connect();try{await c.query("SET ROLE service_role");}catch(e){c.release(true);throw e;}return {async query<T>(sql:string,params?:readonly unknown[]){const r=await c.query(sql,params?[...params]:[]);return {rows:r.rows as T[]};},release(){c.release();}};}};
 const db=postgresShadowDatabase(pool);
 const o:Observation={game_id:9001,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
 const cross:Observation={...o,observed_at:60,elapsed:32,points:50,tier:null};
 const f:FinalGame={game_id:9001,observed_at:120,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
 try{
  const a=await Promise.all([persistShadowBatch(db,"ci-driver",[o,cross],[f],120),persistShadowBatch(db,"ci-driver",[o,cross],[f],120)]);
  check(a.reduce((n,r)=>n+r.insertedObservations,0)===2,"concurrent observations");
  check(a.reduce((n,r)=>n+r.insertedFinals,0)===1,"concurrent finals");
  const report=await readShadowReport(db,"ci-driver",120);
  check(report.hits===1&&report.precision===1&&report.meanSampledLeadUpperBound===8,"report");
  let rejected=false;try{await persistShadowBatch(db,"ci-driver",[{...o,points:35}],[],120);}catch{rejected=true;}
  check(rejected,"conflict");
  const first=await pruneShadowStorage(pool,RETENTION_SECONDS+60,1);
  check(first.deletedObservations===1&&first.deletedFinals===0,"strict cutoff");
  const second=await pruneShadowStorage(pool,RETENTION_SECONDS+121,10);
  check(second.deletedObservations===1&&second.deletedFinals===1,"remaining expired rows");
  const empty=await pruneShadowStorage(pool,RETENTION_SECONDS+121,10);
  check(empty.deletedObservations===0&&empty.deletedFinals===0,"idempotent cleanup");
 }finally{await raw.end();}
});
