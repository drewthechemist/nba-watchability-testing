import {test} from "node:test";
import assert from "node:assert/strict";
import {handle} from "./index.ts";
const secret="unit-test-credential-not-for-production";
const env=(k:string)=>({HOOP_BUDGET_SECRET:secret,SUPABASE_URL:"https://example.test",SUPABASE_SERVICE_ROLE_KEY:"test-only"} as Record<string,string>)[k]||"";
const req=(key=secret,body?:string)=>new Request("https://example.test",{method:"POST",headers:{"x-budget-secret":key},body});
test("reject unauthorized and argument-bearing requests before RPC",async()=>{
 let calls=0;
 const send=async()=>{calls++;return Response.json(true)};
 assert.equal((await handle(req("wrong"),env,send)).status,401);
 assert.equal((await handle(req(secret,"{}"),env,send)).status,400);
 assert.equal((await handle(req(),()=>"",send)).status,401);
 assert.equal((await handle(new Request("https://example.test"),env,send)).status,405);
 assert.equal(calls,0);
});
test("only fixed RPC, exact boolean admission",async()=>{
 for(const admitted of [true,false]){
  const r=await handle(req(),env,async(url,init)=>{
   assert.equal(url,"https://example.test/rest/v1/rpc/hoop_background_admit");
   assert.equal(init?.body,"{}");
   return Response.json(admitted);
  });
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{admitted});
 }
});
test("fail closed on malformed response, database error and network error",async()=>{
 for(const send of [async()=>Response.json({admitted:true}),async()=>new Response("",{status:500}),async()=>{throw Error("network")}])assert.equal((await handle(req(),env,send)).status,503);
});

test("accept zero-byte POST streams but reject whitespace",async()=>{
 let calls=0;const send=async()=>{calls++;return Response.json(true)};
 assert.equal((await handle(req(secret,""),env,send)).status,200);
 assert.equal((await handle(req(secret," "),env,send)).status,400);
 assert.equal(calls,1);
});
