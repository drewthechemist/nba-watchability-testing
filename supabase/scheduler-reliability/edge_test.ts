import {handler,makeStore} from "./edge_entry.ts";
const secret="test-secret-".repeat(4);
const env:Record<string,string>={HOOP_SCHEDULER_SECRET:secret,HOOP_SCHEDULER_ENABLED:"true",SUPABASE_URL:"https://mock.invalid",SUPABASE_SERVICE_ROLE_KEY:"test-key",HOOP_GITHUB_DISPATCH_TOKEN:"test-token"};
const req=(method="POST",authorized=true)=>new Request("https://mock.invalid",{method,headers:authorized?{"x-hoop-scheduler-secret":secret}:{}});
const fail=()=>{throw Error("unexpected network")};
function eq(a:unknown,b:unknown){if(a!==b)throw Error(JSON.stringify({a,b}))}
Deno.test("edge method and secret gates",async()=>{const h=handler(k=>env[k],fail);eq((await h(req("GET"))).status,405);eq((await h(req("POST",false))).status,401)});
Deno.test("edge disabled without network",async()=>{const h=handler(k=>k==="HOOP_SCHEDULER_ENABLED"?undefined:env[k],fail);eq((await (await h(req())).json()).status,"disabled")});
Deno.test("edge missing credential fails closed",async()=>{const h=handler(k=>k==="HOOP_GITHUB_DISPATCH_TOKEN"?undefined:env[k],fail);eq((await h(req())).status,503)});
Deno.test("database disabled prevents GitHub calls",async()=>{let calls=0;const h=handler(k=>env[k],async(url)=>{calls++;eq(url,"https://mock.invalid/rest/v1/rpc/hoop_scheduler_enabled");return Response.json(false)});eq((await (await h(req())).json()).status,"disabled");eq(calls,1)});
Deno.test("database error is sanitized",async()=>{const h=handler(k=>env[k],async()=>new Response("private internal details",{status:500}));const r=await h(req());eq(r.status,503);eq((await r.json()).status,"scheduler-error")});
Deno.test("invalid database boolean rejected",async()=>{const h=handler(k=>env[k],async()=>Response.json("true"));eq((await h(req())).status,503)});
Deno.test("invalid active record rejected",async()=>{const s=makeStore(async()=>({kind:"other"}),new Date());let threw=false;try{await s.active()}catch{threw=true}eq(threw,true)});

const diagnosticRequest=(authorized=true)=>new Request("https://mock.invalid",{method:"POST",headers:{"x-hoop-scheduler-mode":"diagnostic",...(authorized?{"x-hoop-scheduler-secret":secret}:{})}});
Deno.test("diagnostic rejects unauthenticated callers",async()=>eq((await handler(k=>env[k],fail)(diagnosticRequest(false))).status,401));
Deno.test("disabled scheduler diagnostic reads exact two workflows without dispatch or reservation",async()=>{
 const calls:string[]=[];
 const h=handler(k=>k==="HOOP_SCHEDULER_ENABLED"?undefined:env[k],async(url,init)=>{
  calls.push(String(url));
  if(String(url).endsWith("/hoop_scheduler_enabled"))return Response.json(false);
  if(String(url).endsWith("/hoop_scheduler_active"))return Response.json(null);
  eq(init?.method,"GET");
  const file=String(url).split("/").at(-1);
  if(file!=="pregame-v04.yml"&&file!=="adaptive-injury-refresh.yml")throw Error("unexpected request");
  return Response.json({name:file==="pregame-v04.yml"?"NBA pregame v04 and odds audit":"Adaptive injury refresh",path:".github/workflows/"+file,state:"active"});
 });
 const r=await h(diagnosticRequest()),p=await r.json();
 eq(r.status,200);eq(p.status,"diagnostic-passed");eq(p.database_enabled,false);eq(p.environment_enabled,false);eq(p.active_reservation,false);eq(calls.length,4);eq(p.workflows.length,2);
});
Deno.test("GitHub denied diagnostic fails safely without disclosing response body",async()=>{
 const h=handler(k=>env[k],async(url)=>{
  if(String(url).endsWith("/hoop_scheduler_enabled"))return Response.json(false);
  if(String(url).endsWith("/hoop_scheduler_active"))return Response.json(null);
  return new Response("sensitive provider details",{status:403});
 });
 const r=await h(diagnosticRequest()),p=await r.json();eq(r.status,503);eq(p.status,"diagnostic-failed");eq(JSON.stringify(p).includes("sensitive"),false);
});
Deno.test("inactive workflow cannot pass diagnostic",async()=>{
 const h=handler(k=>env[k],async(url)=>{
  if(String(url).endsWith("/hoop_scheduler_enabled"))return Response.json(false);
  if(String(url).endsWith("/hoop_scheduler_active"))return Response.json(null);
  const file=String(url).split("/").at(-1);
  return Response.json({name:file==="pregame-v04.yml"?"NBA pregame v04 and odds audit":"Adaptive injury refresh",path:".github/workflows/"+file,state:"disabled_manually"});
 });
 const r=await h(diagnosticRequest());eq(r.status,503);
});
