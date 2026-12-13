// Dedicated request admission only; never proxies arbitrary requests or exposes the provider key.
const env=(k:string)=>Deno.env.get(k)||"";
async function equal(a:string,b:string){
 const e=new TextEncoder(),x=new Uint8Array(await crypto.subtle.digest("SHA-256",e.encode(a))),y=new Uint8Array(await crypto.subtle.digest("SHA-256",e.encode(b)));
 let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;
}
export async function handle(req:Request,getEnv=env,send=fetch){
 const reply=(status:number,body:unknown)=>Response.json(body,{status});
 if(req.method!=="POST")return reply(405,{error:"method"});
 const secret=getEnv("HOOP_BUDGET_SECRET"),provided=req.headers.get("x-budget-secret")||"";
 if(secret.length<32||provided.length>512||!await equal(secret,provided))return reply(401,{error:"unauthorized"});
 // No client-supplied arguments, URLs or request quotas.
 // Hosted HTTP gateways may represent an empty POST as a zero-byte stream.
 // Read only until the first nonempty chunk; never buffer arbitrary input.
 if(req.body!==null){
  const reader=req.body.getReader();
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(value?.byteLength){await reader.cancel();return reply(400,{error:"body not allowed"});}
   }
  }catch{return reply(400,{error:"invalid body"});}
  finally{reader.releaseLock();}
 }
 const base=getEnv("SUPABASE_URL"),key=getEnv("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!key)return reply(503,{error:"configuration"});
 try{
  const r=await send(base+"/rest/v1/rpc/hoop_background_admit",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(4000)});
  if(!r.ok)return reply(503,{error:"admission unavailable"});
  const admitted=await r.json();
  if(typeof admitted!=="boolean")return reply(503,{error:"invalid admission"});
  return reply(200,{admitted});
 }catch{return reply(503,{error:"admission unavailable"});}
}
if(import.meta.main)Deno.serve(req=>handle(req));
