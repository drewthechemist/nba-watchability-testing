import {collectPlays} from "../live-collector/play_collection.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const response=(status:number,body:unknown)=>Response.json(body,{status});
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(3000)});
 if(!r.ok)throw Error("database RPC failed");return r.json();
}
export async function worker(req:Request){
 if(req.method!=="POST")return response(405,{error:"method"});
 const secret=env("HOOP_COLLECTOR_SECRET");
 if(!secret||req.headers.get("x-collector-secret")!==secret)return response(401,{error:"unauthorized"});
 if(!env("BALLDONTLIE_API_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY")||!env("SUPABASE_URL"))return response(503,{error:"configuration"});
 const token=crypto.randomUUID();
 try{
 if(await rpc("hoop_play_claim",{p_token:token})!==true)return response(200,{status:"skipped"});
 const c=await rpc("hoop_play_context",{p_token:token});
 if(!c||!Array.isArray(c.rankings)||!c.history||typeof c.history!=="object"){await rpc("hoop_play_release",{p_token:token});return response(200,{status:"deferred"});}
 const result=await collectPlays(c.rankings,c.history,c.remaining,c.allowance,{now:()=>Date.now()/1000,admit:async(id)=>await rpc("hoop_play_admit",{p_token:token,p_game_id:id})===true,fetchPlays:async(id)=>{const u=new URL("https://api.balldontlie.io/v1/plays");u.searchParams.set("game_id",String(id));const r=await fetch(u,{headers:{Authorization:env("BALLDONTLIE_API_KEY")},signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error("upstream failed");return r.json();}});
 if(await rpc("hoop_play_finish",{p_token:token,p_history:result.history,p_ok:true})!==true)return response(409,{error:"lease expired"});
 return response(200,{status:result.status,rejection:"rejection" in result?result.rejection:null,diagnostics:"diagnostics" in result?result.diagnostics:null,shadow:"shadow" in result?result.shadow:null});
 }catch{try{await rpc("hoop_play_finish",{p_token:token,p_history:{},p_ok:false});}catch{}return response(503,{error:"collection failed"});}
}
if(import.meta.main)Deno.serve(worker);
