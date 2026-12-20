const env=(k:string)=>Deno.env.get(k)||"";
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function equal(a:string,b:string){if(a.length<32||b.length>512)return false;const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const x=await hash(a),y=await hash(b);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply(405,{error:"method"});
 if(!await equal(env("HOOP_PUBLISH_SECRET"),req.headers.get("x-publish-secret")||""))return reply(401,{error:"unauthorized"});
 try{
 const raw=await req.text();if(raw.length>250000)return reply(413,{error:"size"});
 const b=JSON.parse(raw);
 if(!Array.isArray(b.records)||b.records.length<1||b.records.length>100)return reply(400,{error:"invalid batch"});
 const key=env("SUPABASE_SERVICE_ROLE_KEY");if(!key)return reply(503,{error:"unavailable"});
 const res=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/hoop_ingest_player_forecast_ledger",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_records:b.records}),signal:AbortSignal.timeout(20000)});
 if(!res.ok)return reply(422,{error:"ledger rejected"});
 return reply(200,await res.json());
 }catch{return reply(500,{error:"ledger operation failed"});}
});