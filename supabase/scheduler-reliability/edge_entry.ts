import {tick,type Store,type Active} from "./controller.ts";
import type {Slot} from "./schedule.ts";
import type {Outcome} from "./dispatch.ts";
type Feed=Awaited<ReturnType<Store["pregame"]>>;
type Rpc=(name:string,args?:Record<string,unknown>)=>Promise<unknown>;
export function makeStore(rpc:Rpc,now:Date):Store{
 const bool=async(name:string,args?:Record<string,unknown>)=>{const x=await rpc(name,args);if(typeof x!=="boolean")throw Error("invalid rpc response");return x};
 const feed=async()=>await rpc("hoop_scheduler_pregame") as Feed;
 return {
 enabled:()=>bool("hoop_scheduler_enabled"),
 active:async()=>{const x=await rpc("hoop_scheduler_active");if(x===null)return null;
  if(!x||typeof x!=="object")throw Error("invalid active record");
  const r=x as Record<string,unknown>;
  if(typeof r.slot_key!=="string"||typeof r.claimed_at!=="string"||!["pregame","injury"].includes(String(r.kind))||!["reserved","accepted","uncertain"].includes(String(r.state)))throw Error("invalid active record");
  const kind=r.kind as Slot["kind"];
  return {slot:{key:r.slot_key,kind,workflow:kind==="pregame"?"pregame-v04.yml":"adaptive-injury-refresh.yml"},claimedAt:r.claimed_at,state:r.state,runId:r.github_run_id===null?undefined:r.github_run_id} as Active;
 },
 reserve:(s:Slot)=>bool("hoop_scheduler_reserve",{p_key:s.key,p_kind:s.kind}),
 record:async(s:Slot,o:Outcome)=>{if(!await bool("hoop_scheduler_record",{p_key:s.key,p_state:o.state,p_run_id:o.runId??null}))throw Error("dispatch transition conflict")},
 finish:(key,id,success)=>bool("hoop_scheduler_finish",{p_key:key,p_run_id:id,p_success:success}),
 pregame:feed,
 injuryDue:async()=>bool("hoop_scheduler_injury_due")
 };
}
export function handler(env:(key:string)=>string|undefined,transport:typeof fetch=fetch){
 return async(req:Request)=>{
  if(req.method!=="POST")return new Response(null,{status:405});
  const secret=env("HOOP_SCHEDULER_SECRET");
  if(!secret||secret.length<32||req.headers.get("x-hoop-scheduler-secret")!==secret)return new Response(null,{status:401});
  const diagnostic=req.headers.get("x-hoop-scheduler-mode")==="diagnostic";
  if(!diagnostic&&env("HOOP_SCHEDULER_ENABLED")!=="true")return Response.json({status:"disabled"});
  const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY"),token=env("HOOP_GITHUB_DISPATCH_TOKEN");
  if(!url||!key||!token)return Response.json({status:"missing-configuration"},{status:503});
  const rpc:Rpc=async(name,args={})=>{
   const r=await transport(url.replace(/\/$/,"")+"/rest/v1/rpc/"+name,{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(args)});
   if(!r.ok)throw Error("rpc rejected");
   return await r.json();
  };
  try{
   const now=new Date(),store=makeStore(rpc,now);
   if(diagnostic){
    const databaseEnabled=await store.enabled();
    const active=await store.active();
    const workflows=[];
    for(const [file,expected] of [["pregame-v04.yml","NBA pregame v04 and odds audit"],["adaptive-injury-refresh.yml","Adaptive injury refresh"]]){
     const r=await transport("https://api.github.com/repos/drewthechemist/nba-watchability-testing/actions/workflows/"+file,{
      method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10"}
     });
     let verified=false;
     if(r.ok){const w=await r.json();verified=w?.name===expected&&w?.path===".github/workflows/"+file&&w?.state==="active";}
     workflows.push({file,http_status:r.status,verified});
    }
    const ok=workflows.every(w=>w.verified);
    return Response.json({status:ok?"diagnostic-passed":"diagnostic-failed",database_enabled:databaseEnabled,environment_enabled:env("HOOP_SCHEDULER_ENABLED")==="true",active_reservation:active!==null,workflows},{status:ok?200:503});
   }
   return Response.json({status:await tick(store,token,now,transport)})
  }
  catch{return Response.json({status:"scheduler-error"},{status:503})}
 };
}
if(import.meta.main)Deno.serve(handler(k=>Deno.env.get(k)));
