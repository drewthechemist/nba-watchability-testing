// Dedicated player worker, staged only. Shared admission required for every upstream call.
import {collectPlayerStats,type History} from "../live-collector/player_collection.ts";
import {active} from "../live-collector/index.ts";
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
  // Temporary independent identity lookup; will be replaced by private score-slate cache.
  if(await rpc("hoop_api_admit",{})!==true)throw Error("identity admission denied");
  const now=new Date(),date=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  const u=new URL("https://api.balldontlie.io/v1/games");
  u.searchParams.append("dates[]",date(new Date(now.getTime()-86400000)));u.searchParams.append("dates[]",date(now));u.searchParams.set("per_page","100");
  const get=async(url:string)=>{const r=await fetch(url,{headers:{Authorization:env("BALLDONTLIE_API_KEY")},signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error("upstream failed");return r.json()};
  const raw=await get(u.toString());
  if(!Array.isArray(raw.data)||raw.meta?.next_cursor!=null||new Set(raw.data.map((g:any)=>g.id)).size!==raw.data.length)throw Error("invalid slate");
  const games=raw.data.filter((g:any)=>active(g)&&Number.isSafeInteger(g.id)&&typeof g.date==="string"&&Number.isSafeInteger(g.home_team?.id)&&Number.isSafeInteger(g.visitor_team?.id));
  const result=await collectPlayerStats(games,history as History,{admit:async()=>await rpc("hoop_api_admit",{})===true,fetchBoxes:()=>get("https://api.balldontlie.io/v1/box_scores/live"),now:()=>Date.now()/1000});
  const ok=result.status==="ok"||result.status==="idle";
  if(await rpc("hoop_player_finish",{p_token:token,p_observed:new Date().toISOString(),p_history:result.history,p_ok:ok})!==true)return response(409,{error:"lease expired"});
  return response(ok?200:503,{status:result.status,matched_games:Object.keys(result.history).length});
 }catch{
  try{await rpc("hoop_player_finish",{p_token:token,p_observed:null,p_history:null,p_ok:false})}catch{}
  return response(503,{error:"collection failed"});
 }
}
if(import.meta.main)Deno.serve(worker);
