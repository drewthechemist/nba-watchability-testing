import {tick,type Store,type Active} from "./controller.ts";
import type {Slot} from "./schedule.ts";
const now=new Date("2026-12-15T10:00:00Z");
const slot:Slot={kind:"pregame",key:"2026-12-15:pregame:5",workflow:"pregame-v04.yml"};
const active:Active={slot,claimedAt:now.toISOString(),runId:123,state:"accepted"};
const run={id:123,status:"completed",conclusion:"success",head_branch:"main",event:"workflow_dispatch",created_at:now.toISOString(),name:"NBA pregame v04 and odds audit"};
function eq(a:unknown,b:unknown){if(a!==b)throw Error(JSON.stringify({a,b}))}
function fixture(patch:Partial<Store>={}):Store{return {enabled:async()=>true,active:async()=>null,injuryDue:async()=>false,reserve:async()=>true,record:async()=>{},pregame:async()=>null,finish:async()=>true,...patch}}
const forbidden=()=>{throw Error("unexpected network")};
Deno.test("disabled controller never accesses network",async()=>eq(await tick(fixture({enabled:async()=>false}),"test",now,forbidden),"disabled"));
Deno.test("missing credential fails closed",async()=>eq(await tick(fixture(),"",now,forbidden),"missing-credential"));
Deno.test("uncertain active slot holds all dispatch",async()=>eq(await tick(fixture({active:async()=>({...active,state:"uncertain"})}),"test",now,forbidden),"reconciliation-required"));
Deno.test("due slot reserved before single dispatch",async()=>{let reserved=false;const s=fixture({reserve:async()=>{reserved=true;return true}});eq(await tick(s,"test",now,async(_,init)=>{if(init?.method==="GET"){eq(reserved,false);return Response.json({total_count:0,workflow_runs:[]})}eq(reserved,true);return new Response(null,{status:204})}),"accepted")});
Deno.test("no due slot does not dispatch",async()=>eq(await tick(fixture(),"test",new Date("2026-12-15T12:00:00Z"),forbidden),"not-due"));
Deno.test("completed workflow without publication stays pending",async()=>eq(await tick(fixture({active:async()=>active,finish:async()=>{throw Error("premature finish")}}),"test",now,async()=>Response.json(run)),"publication-pending"));
Deno.test("verified publication closes exact slot",async()=>{let finished=false;const s=fixture({active:async()=>active,pregame:async()=>({date:"2026-12-15",captured_at:now.toISOString(),complete_remaining_slate:true,model:"v0.4-star-v2"}),finish:async(key,id,success)=>{eq(key,slot.key);eq(id,123);eq(success,true);finished=true;return true}});eq(await tick(s,"test",now,async()=>Response.json(run)),"pregame-published");eq(finished,true)});
Deno.test("failed workflow recorded, not retried",async()=>eq(await tick(fixture({active:async()=>active,finish:async(_,__,success)=>{eq(success,false);return true}}),"test",now,async()=>Response.json({...run,conclusion:"failure"})),"workflow-failed"));

Deno.test("external queued collection blocks reservation",async()=>{
 const s=fixture({reserve:async()=>{throw Error("unexpected reservation")}});
 eq(await tick(s,"test",now,async(_,init)=>{eq(init?.method,"GET");return Response.json({total_count:1,workflow_runs:[{id:1}]})}),"external-workflow-hold");
});
Deno.test("GitHub access failure blocks reservation",async()=>{
 const s=fixture({reserve:async()=>{throw Error("unexpected reservation")}});
 eq(await tick(s,"test",now,async()=>new Response(null,{status:403})),"external-workflow-hold");
});
Deno.test("malformed external run response blocks reservation",async()=>{
 const s=fixture({reserve:async()=>{throw Error("unexpected reservation")}});
 eq(await tick(s,"test",now,async()=>Response.json({total_count:0})),"external-workflow-hold");
});
Deno.test("fresh publication in daily slot prevents duplicate dispatch",async()=>{
 const s=fixture({pregame:async()=>({date:"2026-12-15",captured_at:now.toISOString(),complete_remaining_slate:true,model:"v0.4-star-v2"}),reserve:async()=>{throw Error("unexpected reservation")}});
 eq(await tick(s,"test",now,async(_,init)=>{eq(init?.method,"GET");return Response.json({total_count:0,workflow_runs:[]})}),"slot-already-published");
});
Deno.test("injury workflow busy blocks pregame",async()=>{
 const s=fixture({reserve:async()=>{throw Error("unexpected reservation")}});
 eq(await tick(s,"test",now,async(url)=>String(url).includes("adaptive-injury-refresh.yml")?Response.json({total_count:1,workflow_runs:[{id:2}]}):Response.json({total_count:0,workflow_runs:[] })),"external-workflow-hold");
});
