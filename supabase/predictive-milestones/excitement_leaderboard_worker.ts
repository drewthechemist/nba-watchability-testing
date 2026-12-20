import {buildLeaderboard} from "./excitement_leaderboard.ts";
type RPC=(name:string,args?:Record<string,unknown>)=>Promise<any>;
export async function evaluateOnce(rpc:RPC){
 const input=await rpc("hoop_excitement_leaderboard_input");
 if(input?.status==="idle")return {status:"idle"};
 if(input?.status==="capacity")return {status:"capacity"};
 if(!input||typeof input.archive_through!=="string"||!Number.isFinite(Date.parse(input.archive_through))||!Array.isArray(input.rows)||!input.rows.length||input.rows.length>20000||input.count!==input.rows.length)throw Error("Invalid archive");
 const report=buildLeaderboard(input.rows);
 if(report.invalid||report.observations!==input.count||!report.games)throw Error("Invalid report");
 const ok=await rpc("hoop_excitement_leaderboard_finish",{p_archive_through:input.archive_through,p_report:report});
 return {status:ok===true?"persisted":"skipped",observations:report.observations,games:report.games};
}
export function leaderboardWorker(secret:string,rpc:RPC){
 return async(req:Request)=>{
 if(req.method!=="POST")return Response.json({error:"method"},{status:405});
 const supplied=req.headers.get("x-collector-secret")||"";
 if(secret.length<32||supplied.length>512)return Response.json({error:"unauthorized"},{status:401});
 const hash=async(v:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
 const a=await hash(secret),b=await hash(supplied);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 if(diff!==0)return Response.json({error:"unauthorized"},{status:401});
 try{return Response.json(await evaluateOnce(rpc));}catch{return Response.json({error:"leaderboard evaluation failed"},{status:503});}
 };
}
if(import.meta.main){
 const env=(name:string)=>Deno.env.get(name)||"";
 const base=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY");
 const rpc:RPC=async(name,args={})=>{
 if(!base||!key)throw Error("missing configuration");
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("RPC failed");return r.json();
 };
 Deno.serve(leaderboardWorker(env("HOOP_COLLECTOR_SECRET"),rpc));
}
