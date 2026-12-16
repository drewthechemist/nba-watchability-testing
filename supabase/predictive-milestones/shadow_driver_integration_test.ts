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
  // Exercise actual multi-row INSERT, scoped game reads, replay and rollback.
  const bulk=Array.from({length:1001},(_,i):Observation=>({game_id:9100,player_id:i+1,observed_at:20,elapsed:24,points:0,tier:null}));
  const inserted=await persistShadowBatch(db,"ci-bulk",bulk,[],120);
  check(inserted.insertedObservations===1001,"bulk chunk boundary");
  check((await persistShadowBatch(db,"ci-bulk",bulk,[],120)).insertedObservations===0,"bulk replay");
  const extra:Observation={...bulk[0],game_id:9101};
  check((await persistShadowBatch(db,"ci-bulk",[extra],[],120)).insertedObservations===1,"unrelated game write");
  rejected=false;try{await persistShadowBatch(db,"ci-bulk",[{...bulk[0],points:1},{...extra,game_id:9102}],[],120);}catch{rejected=true;}
  check(rejected,"scoped conflicting replay");
  const proof=await pool.connect();try{
   const counts=await proof.query<{game_id:number;n:number}>("SELECT game_id::int,count(*)::int AS n FROM hooptensity_predictive_private.observations WHERE model_version=$1 GROUP BY game_id ORDER BY game_id",["ci-bulk"]);
   check(counts.rows.length===2&&counts.rows[0].n===1001&&counts.rows[1].n===1,"bulk rollback and isolation");
   await proof.query("DELETE FROM hooptensity_predictive_private.observations WHERE model_version=$1",["ci-bulk"]);
  }finally{proof.release();}
  // More than the legacy global cap, with deterministic resolved outcomes.
  const stress=await pool.connect();try{
   await stress.query("INSERT INTO hooptensity_predictive_private.observations(model_version,game_id,player_id,observed_at,elapsed,points,tier) SELECT 'ci-scale',9200+g,p,to_timestamp(t),t::float8/100,0,NULL FROM generate_series(1,10) g CROSS JOIN generate_series(1,25) p CROSS JOIN generate_series(1,401) t");
   await stress.query("INSERT INTO hooptensity_predictive_private.final_games(game_id,observed_at,coverage,players) SELECT 9200+g,to_timestamp(500),'complete',(SELECT jsonb_agg(jsonb_build_object('player_id',p,'points',0)) FROM generate_series(1,25) p) FROM generate_series(1,10) g");
   const n=await stress.query<{n:number}>("SELECT count(*)::int AS n FROM hooptensity_predictive_private.observations WHERE model_version='ci-scale'");
   check(n.rows[0].n===100250,"stress fixture exceeds old cap");
  }finally{stress.release();}
  try{
   const scale=await readShadowReport(db,"ci-scale",500);
   check(scale.games===11&&scale.noAlerts===250&&scale.unobserved===1&&scale.unresolvedGames===0,"complete report beyond old cap");
   check((await persistShadowBatch(db,"ci-scale",[{game_id:9300,player_id:1,observed_at:400,elapsed:4,points:0,tier:null}],[],500)).insertedObservations===1,"write beyond old global capacity");
   const updated=await readShadowReport(db,"ci-scale",500);
   check(updated.unresolvedGames===1&&updated.noAlerts===250,"unresolved count at scale");
  }finally{
   const cleanup=await pool.connect();try{
    await cleanup.query("DELETE FROM hooptensity_predictive_private.observations WHERE model_version='ci-scale'");
    await cleanup.query("DELETE FROM hooptensity_predictive_private.final_games WHERE game_id BETWEEN 9201 AND 9210");
   }finally{cleanup.release();}
  }
  const first=await pruneShadowStorage(pool,RETENTION_SECONDS+60,1);
  check(first.deletedObservations===1&&first.deletedFinals===0,"strict cutoff");
  const second=await pruneShadowStorage(pool,RETENTION_SECONDS+121,10);
  check(second.deletedObservations===1&&second.deletedFinals===1,"remaining expired rows");
  const empty=await pruneShadowStorage(pool,RETENTION_SECONDS+121,10);
  check(empty.deletedObservations===0&&empty.deletedFinals===0,"idempotent cleanup");
 }finally{await raw.end();}
});
