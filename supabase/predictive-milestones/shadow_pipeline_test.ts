import {processShadowSnapshot,readShadowReport} from "./shadow_pipeline.ts";
import type {ShadowDatabase,ShadowTransaction} from "./shadow_persistence.ts";
import type {ShadowStore} from "./shadow_storage.ts";
import type {Row} from "./momentum.ts";
import type {History,Sample} from "./player_collection.ts";
import type {FinalGame} from "./shadow_outcomes.ts";
const row:Row={game_id:1,matchup:"A @ B",score:54,period:3,clock:"11:59",home_score:65,away_score:62,reasons:[],critical:false};
const sample=(points:number,at:number):Sample=>({game_id:1,period:3,home_score:65,away_score:62,observed_at:at,players:[{player_id:1,name:"Test Player",pts:points,reb:0,ast:0,stl:0,blk:0,fg3m:0}]});
const h:History={"1":{current:sample(34,20),previous:sample(30,10)}};
const final:FinalGame={game_id:1,observed_at:120,completed:true,coverage:"complete",players:[{player_id:1,points:52}]};
const input={enabled:true,version:"v1",rows:[row],history:h,finals:[],now:20};
function check(v:boolean){if(!v)throw Error("assertion failed");}
function fake(){
 let state:ShadowStore={observations:[],finals:[]};let calls=0;
 const db:ShadowDatabase={async transaction<T>(work:(tx:ShadowTransaction)=>Promise<T>){
  calls++;const next=structuredClone(state);
  const result=await work({async load(){return structuredClone(next)},async insertObservations(_v,rows){next.observations.push(...rows)},async insertFinals(rows){next.finals.push(...rows)}});
  state=next;return result;
 }};
 return {db,calls:()=>calls};
}
Deno.test("disabled gate never opens database transaction",async()=>{
 const x=fake();const r=await processShadowSnapshot(x.db,{...input,enabled:false});
 check(r.status==="disabled"&&x.calls()===0);
});
Deno.test("capture, replay, resolve and report complete game",async()=>{
 const x=fake();const a=await processShadowSnapshot(x.db,input);
 check(a.status==="persisted"&&a.captured===1&&a.insertedObservations===1);
 const replay=await processShadowSnapshot(x.db,input);
 check(replay.status==="persisted"&&replay.insertedObservations===0);
 const interim=await readShadowReport(x.db,"v1",20);
 check(interim.unresolvedGames===1&&interim.precision===null);
 const cross=await processShadowSnapshot(x.db,{...input,rows:[{...row,clock:"04:00"}],history:{"1":{current:sample(50,60),previous:sample(34,20)}},now:60});
 check(cross.status==="persisted"&&cross.insertedObservations===1);
 await processShadowSnapshot(x.db,{...input,rows:[],history:{},finals:[final],now:120});
 const report=await readShadowReport(x.db,"v1",120);
 check(report.hits===1&&report.precision===1&&report.observedRecall===1&&report.unresolvedGames===0);
 check(report.sampledLeadCount===1&&Math.abs(report.meanSampledLeadUpperBound!-8)<0.02);
});
