import {persistShadowBatch,type ShadowDatabase,type ShadowTransaction} from "./shadow_persistence.ts";
import type {ShadowStore} from "./shadow_storage.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
const o:Observation={game_id:1,player_id:1,observed_at:20,elapsed:24,points:34,tier:"high-confidence pursuit"};
const f:FinalGame={game_id:1,observed_at:60,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
function check(v:boolean){if(!v)throw Error("assertion failed");}
async function rejects(fn:()=>Promise<unknown>){let failed=false;try{await fn()}catch{failed=true}check(failed);}
function fake(fail=false){
 let state:ShadowStore={observations:[],finals:[]};
 const db:ShadowDatabase={async transaction<T>(work:(tx:ShadowTransaction)=>Promise<T>){
  const next=structuredClone(state);
  const tx:ShadowTransaction={async load(){return structuredClone(next)},async insertObservations(_v,rows){next.observations.push(...rows)},async insertFinals(rows){if(fail)throw Error("write failed");next.finals.push(...rows)}};
  const result=await work(tx);state=next;return result;
 }};
 return {db,state:()=>state};
}
Deno.test("persist and replay without duplicate writes",async()=>{
 const x=fake();
 const a=await persistShadowBatch(x.db,"v1",[o],[f],60);
 const b=await persistShadowBatch(x.db,"v1",[o],[f],60);
 check(a.insertedObservations===1&&a.insertedFinals===1);
 check(b.insertedObservations===0&&b.insertedFinals===0);
 await rejects(()=>persistShadowBatch(x.db,"v1",[{...o,points:35}],[],60));
 check(x.state().observations.length===1);
});
Deno.test("transaction failure and invalid batches do not commit",async()=>{
 const x=fake(true);
 await rejects(()=>persistShadowBatch(x.db,"v1",[o],[f],60));
 check(x.state().observations.length===0&&x.state().finals.length===0);
 await rejects(()=>persistShadowBatch(x.db,"",[],[],60));
 await rejects(()=>persistShadowBatch(x.db,"v1",Array(5001).fill(o),[],60));
});
