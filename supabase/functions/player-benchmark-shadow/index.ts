import {careerLiveObservationShadow} from "./career_live_observation_shadow.ts";
import {seasonDescriptorShadow} from "./season_descriptor_shadow.ts";
import {benchmarkShadow} from "./player_benchmark_shadow.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
async function equal(a:string,b:string){if(a.length<32||b.length>512)return false;const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const x=await hash(a),y=await hash(b);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
async function rpc(name:string,args:unknown={}){const key=env("SUPABASE_SERVICE_ROLE_KEY");const res=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(args)});if(!res.ok)throw Error(name+" "+res.status);return await res.json();}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply(405,{error:"method"});
 try{
 const raw=await req.text();if(raw.length>150000)return reply(413,{error:"size"});
 const body=JSON.parse(raw);
 if(body?.mode==="publish"||body?.mode==="publish_season"){
 if(!await equal(env("HOOP_PUBLISH_SECRET"),req.headers.get("x-publish-secret")||""))return reply(401,{error:"unauthorized"});
 const count=await rpc(body.mode==="publish_season"?"hoop_ingest_player_season_context":"hoop_ingest_player_benchmarks",{p:body.snapshot});return reply(200,{status:"published",count});
 }
 if(body?.mode==="sample"){
 if(!await equal(env("SUPABASE_SERVICE_ROLE_KEY"),(req.headers.get("Authorization")||"").replace(/^Bearer /,""))&&!await equal(env("HOOP_COLLECTOR_SECRET"),req.headers.get("x-collector-secret")||""))return reply(401,{error:"unauthorized"});
 const input=await rpc("hoop_player_benchmark_shadow_input");if(!input.snapshot||!input.rows?.length)return reply(200,{status:"idle",snapshot:!!input.snapshot});
 const rows=benchmarkShadow(input.rows,input.history,input.snapshot,input.now,input.slate_date);const count=rows.length?await rpc("hoop_record_player_benchmark_shadow",{p:rows}):0;let descriptors=0,careerDescriptors=0;try{const season=await rpc("hoop_get_player_season_context",{p_date:input.slate_date});const items=seasonDescriptorShadow(input.rows,input.history,season,input.now,input.slate_date);if(items.length)descriptors=await rpc("hoop_record_player_season_descriptors",{p:items});}catch(e){console.error("season descriptor:",String(e));}try{const career=await rpc("hoop_get_certified_career_context",{p_date:input.slate_date});if(career){const season=await rpc("hoop_get_player_season_context",{p_date:input.slate_date});const items=careerLiveObservationShadow(input.rows,input.history,season,input.now,input.slate_date,career);if(items.length)careerDescriptors=await rpc("hoop_record_career_descriptor_observations",{p:items});}}catch(e){console.error("career shadow:",String(e));}return reply(200,{status:"sampled",count,candidates:rows.length,descriptors,careerDescriptors});
 }
 return reply(400,{error:"mode"});
 }catch(e){console.error(String(e));return reply(500,{error:"benchmark operation failed"});}
});
