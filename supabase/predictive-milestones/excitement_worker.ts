import {sampleLiveExcitement} from "./excitement_live_adapter.ts";
type RPC=(name:string,args?:Record<string,unknown>)=>Promise<any>;
export async function sampleOnce(rpc:RPC){
 const input=await rpc("hoop_excitement_shadow_input");
 if(!input||!Array.isArray(input.rows)||!Number.isSafeInteger(input.revision)||!input.history||typeof input.history!=="object")throw Error("Invalid shadow input");
 if(!input.rows.length||!Number.isFinite(input.observed)||!Number.isFinite(input.now)||input.now<input.observed||input.now-input.observed>30)return {status:"idle"};
 const result=sampleLiveExcitement(input.rows,input.observed,input.now,input.history);
 if(!Object.keys(result.history).length)return {status:"no_valid_games"};
 const ok=await rpc("hoop_excitement_shadow_finish",{p_revision:input.revision,p_observed:input.observed,p_history:result.history,p_watches:result.watches});
 if(ok!==true)return {status:"skipped"};
 return {status:"sampled",games:Object.keys(result.history).length,watches:result.watches.length};
}
export function worker(secret:string,rpc:RPC){
 return async(req:Request)=>{
 if(req.method!=="POST")return Response.json({error:"method"},{status:405});
 const supplied=req.headers.get("x-collector-secret")||"";
 if(secret.length<32||supplied.length>512)return Response.json({error:"unauthorized"},{status:401});
 const hash=async(v:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
 const a=await hash(secret),b=await hash(supplied);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 if(diff!==0)return Response.json({error:"unauthorized"},{status:401});
 try{return Response.json(await sampleOnce(rpc));}catch{return Response.json({error:"shadow sampling failed"},{status:503});}
 };
}
if(import.meta.main){
 const env=(name:string)=>Deno.env.get(name)||"";
 const base=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY");
 const rpc:RPC=async(name,args={})=>{
 if(!base||!key)throw Error("missing configuration");
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error("RPC failed");
 return r.json();
 };
 Deno.serve(worker(env("HOOP_COLLECTOR_SECRET"),rpc));
}
