import {normalizeFinal} from "./outcomes.ts";
const env=(k:string)=>Deno.env.get(k)||"";
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});
 if(!r.ok)throw Error("database RPC failed");return r.json();
}
async function provider(path:string,params:Record<string,string>){
 if(await rpc("hoop_background_admit",{})!==true)return null;
 const u=new URL("https://api.balldontlie.io/v1/"+path);
 for(const [k,v] of Object.entries(params))u.searchParams.append(k,v);
 const r=await fetch(u,{headers:{Authorization:env("BALLDONTLIE_API_KEY")},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("provider request failed");return r.json();
}
export async function worker(req:Request){
 if(req.method!=="POST")return Response.json({error:"method"},{status:405});
 const secret=env("HOOP_COLLECTOR_SECRET");
 if(!secret||req.headers.get("x-collector-secret")!==secret)return Response.json({error:"unauthorized"},{status:401});
 if(!env("BALLDONTLIE_API_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY")||!env("SUPABASE_URL"))return Response.json({error:"configuration"},{status:503});
 try{
  const work=await rpc("hoop_research_final_claim",{});
  if(!work)return Response.json({status:"idle"});
  if(!Number.isSafeInteger(work.game_id)||work.game_id<=0||typeof work.token!=="string")throw Error("invalid claim");
  const finish=async(status:string,players:unknown=null)=>rpc("hoop_research_final_finish",{p_token:work.token,p_game_id:work.game_id,p_status:status,p_players:players});
  try{
   if(work.final_game){
    const raw=await provider("stats",{"game_ids[]":String(work.game_id),per_page:"100"});
    if(!raw){await finish("deferred");return Response.json({status:"deferred"});}
    const final=normalizeFinal(work.final_game,raw);
    if(!final){await finish("retry");return Response.json({status:"unmatched"});}
    if(await finish("complete",final.players)!==true)throw Error("lease expired");
    return Response.json({status:"complete",players:final.players.length});
   }
   const detail=await provider("games/"+work.game_id,{});
   if(!detail){await finish("deferred");return Response.json({status:"deferred"});}
   const g=detail.data;
   if(!g||g.id!==work.game_id||typeof g.status!=="string"||!/^final(?:\/\d*ot)?$/i.test(g.status.trim())){await finish("not_final");return Response.json({status:"not_final"});}
   // Stage final metadata in the queue; the next invocation obtains a separate admission.
   if(await rpc("hoop_research_final_stage",{p_token:work.token,p_game_id:work.game_id,p_final:{id:g.id,status:g.status,period:g.period,home_team:{id:g.home_team?.id},visitor_team:{id:g.visitor_team?.id},home_team_score:g.home_team_score,visitor_team_score:g.visitor_team_score}})!==true)throw Error("lease expired");
   return Response.json({status:"staged"});
  }catch{await finish("retry");return Response.json({status:"retry"},{status:503});}
 }catch{return Response.json({status:"collection failed"},{status:503});}
}
if(import.meta.main)Deno.serve(worker);
