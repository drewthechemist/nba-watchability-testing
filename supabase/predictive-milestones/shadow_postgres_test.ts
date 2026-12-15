import {postgresShadowDatabase,type PgConnection} from "./shadow_postgres.ts";
import {persistShadowBatch} from "./shadow_persistence.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
const o:Observation={game_id:1,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
const f:FinalGame={game_id:1,observed_at:60,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
function check(v:boolean){if(!v)throw Error("assertion failed");}
function fake(fail=false){
 const calls:{sql:string,params?:readonly unknown[]}[]=[];
 let released=0;
 const c:PgConnection={async query<T>(sql:string,params?:readonly unknown[]){calls.push({sql,params});if(fail&&sql.startsWith("INSERT")&&sql.includes("final_games"))throw Error("injected final failure");return {rows:[] as T[]};},release(){released++;}};
 return {db:postgresShadowDatabase({async connect(){return c;}}),calls,released:()=>released};
}
Deno.test("connector locks before reads, binds values and commits on same connection",async()=>{
 const x=fake();const r=await persistShadowBatch(x.db,"v1",[o],[f],60);
 check(r.insertedObservations===1&&r.insertedFinals===1);
 check(x.calls[0].sql==="BEGIN"&&x.calls[1].sql.includes("pg_advisory_xact_lock"));
 check(x.calls.at(-1)?.sql==="COMMIT"&&x.released()===1);
 const insert=x.calls.find(q=>q.sql.startsWith("INSERT")&&q.sql.includes("observations"));
 check(insert?.params?.[0]==="v1"&&insert?.params?.[3]===20);
});
Deno.test("connector rolls back and releases on failed final write",async()=>{
 const x=fake(true);let failed=false;try{await persistShadowBatch(x.db,"v1",[o],[f],60);}catch{failed=true;}
 check(failed&&x.calls.at(-1)?.sql==="ROLLBACK"&&x.released()===1);
 check(!x.calls.some(q=>q.sql==="COMMIT"));
});
