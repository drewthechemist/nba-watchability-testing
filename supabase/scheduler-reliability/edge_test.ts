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
