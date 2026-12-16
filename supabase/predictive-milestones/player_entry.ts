// Dedicated player worker, staged only. Shared admission required for every upstream call.
import {collectPlayerStats,type History} from "./player_collection.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const response=(status:number,body:unknown)=>Response.json(body,{status});
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(3000)});
 if(!r.ok)throw Error("database RPC failed");
 return r.json();
}
export async function worker(req:Request){
 if(req.method!=="POST")return response(405,{error:"method"});
 const secret=env("HOOP_COLLECTOR_SECRET");
 if(!secret||req.headers.get("x-collector-secret")!==secret)return response(401,{error:"unauthorized"});
 if(!env("BALLDONTLIE_API_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY")||!env("SUPABASE_URL"))return response(503,{error:"configuration"});
 const token=crypto.randomUUID();
 try{
  const history=await rpc("hoop_player_claim",{p_token:token});
  if(history===null)return response(200,{status:"skipped"});
  if(typeof history!=="object"||Array.isArray(history))throw Error("invalid history");
  const games=await rpc("hoop_identity_read",{});
  if(!Array.isArray(games)){if(await rpc("hoop_player_defer",{p_token:token})!==true)return response(409,{error:"lease expired"});return response(200,{status:"deferred"});}
  const get=async(url:string)=>{const r=await fetch(url,{headers:{Authorization:env("BALLDONTLIE_API_KEY")},signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error("upstream failed");return r.json()};
  const result=await collectPlayerStats(games,history as History,{admit:async()=>await rpc("hoop_player_admit",{p_token:token})===true,fetchBoxes:()=>get("https://api.balldontlie.io/v1/box_scores/live"),now:()=>Date.now()/1000});
  if(result.status==="budget denied"){if(await rpc("hoop_player_defer",{p_token:token})!==true)return response(409,{error:"lease expired"});return response(200,{status:"deferred"});}
  // Normal endpoint synchronization is not a transport failure: retain normal polling cadence.
  const ok=["ok","idle","partial","synchronizing"].includes(result.status);
  if(await rpc("hoop_player_finish",{p_token:token,p_observed:new Date().toISOString(),p_history:result.history,p_ok:ok})!==true)return response(409,{error:"lease expired"});
  return response(ok?200:503,{status:result.status,matched_games:result.matched_games??0,expected_games:result.expected_games??games.length,retained_games:Object.keys(result.history).length});
 }catch{
  try{await rpc("hoop_player_finish",{p_token:token,p_observed:null,p_history:null,p_ok:false})}catch{}
  return response(503,{error:"collection failed"});
 }
}
if(import.meta.main)Deno.serve(worker);
