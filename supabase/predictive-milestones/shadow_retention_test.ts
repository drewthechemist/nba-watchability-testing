import {pruneShadowStorage} from "./shadow_retention.ts";
import {RETENTION_SECONDS} from "./shadow_storage.ts";
import type {PgConnection} from "./shadow_postgres.ts";
function check(v:boolean){if(!v)throw Error("assertion failed");}
async function rejects(fn:()=>Promise<unknown>){let failed=false;try{await fn()}catch{failed=true}check(failed);}
function fake(counts:number[],fail=false){
 const calls:{sql:string,params?:readonly unknown[]}[]=[];
 let released=0,connected=0,i=0;
 const c:PgConnection={async query<T>(sql:string,params?:readonly unknown[]){
  calls.push({sql,params});if(sql.startsWith("WITH victims")){
   if(fail&&i===1)throw Error("injected final cleanup failure");
   return {rows:[{deleted:counts[i++]}] as T[]};
  }return {rows:[] as T[]};
 },release(){released++;}};
 return {pool:{async connect(){connected++;return c;}},calls,released:()=>released,connected:()=>connected};
}
Deno.test("retention uses strict cutoff, deterministic bounded deletes and shared lock",async()=>{
 const x=fake([2,1]);const r=await pruneShadowStorage(x.pool,RETENTION_SECONDS+100,2);
 check(r.deletedObservations===2&&r.deletedFinals===1&&r.mayHaveMore);
 check(x.calls[0].sql==="BEGIN"&&x.calls[1].sql.includes("pg_advisory_xact_lock(721504, 1)"));
 for(const q of x.calls.slice(2,4)){check(q.sql.includes("observed_at<to_timestamp($1)")&&q.sql.includes("LIMIT $2")&&q.params?.[0]===100&&q.params?.[1]===2);}
 check(x.calls.at(-1)?.sql==="COMMIT"&&x.released()===1);
});
Deno.test("retention rejects invalid limits before connection",async()=>{
 const x=fake([]);
 for(const n of [0,10001,1.5,NaN])await rejects(()=>pruneShadowStorage(x.pool,100,n));
 await rejects(()=>pruneShadowStorage(x.pool,Infinity));
 check(x.connected()===0);
});
Deno.test("retention rolls back failed or invalid deletion results",async()=>{
 for(const x of [fake([1],true),fake([3,0])]){
  await rejects(()=>pruneShadowStorage(x.pool,100,2));
  check(x.calls.at(-1)?.sql==="ROLLBACK"&&x.released()===1&&!x.calls.some(q=>q.sql==="COMMIT"));
 }
});
Deno.test("empty cleanup commits without backlog",async()=>{
 const x=fake([0,0]);const r=await pruneShadowStorage(x.pool,100);
 check(!r.mayHaveMore&&r.deletedObservations===0&&r.deletedFinals===0);
});
