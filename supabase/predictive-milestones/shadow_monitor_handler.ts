import type {PgPool} from "./shadow_postgres.ts";
import {runPrivateMonitorService} from "./shadow_monitor_service.ts";
type Config={secret?:string;enabled?:boolean;version:string};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function equal(a:string,b:string){
 const enc=new TextEncoder();
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest("SHA-256",enc.encode(v))));
 const aa=new Uint8Array(x),bb=new Uint8Array(y);let diff=0;
 for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];
 return diff===0;
}
// Trusted server configuration only. No request-controlled flags, timestamps or model versions.
export async function handlePrivateMonitorRequest(req:Request,pool:PgPool,config:Config,clock=()=>Math.floor(Date.now()/1000)){
 if(req.method!=="POST")return json(405,{status:"method_not_allowed"});
 if(!config.secret||config.secret.length<32)return json(503,{status:"unavailable"});
 const supplied=req.headers.get("x-predictive-monitor-secret")??"";
 if(supplied.length>1024||!(await equal(supplied,config.secret)))return json(401,{status:"unauthorized"});
 if(config.enabled!==true)return json(200,{status:"disabled"});
 try{
  const result=await runPrivateMonitorService(pool,config,clock());
  const ok=result.status==="recorded"&&result.tick.reportStatus==="ok";
  const duplicate=result.status==="tick_not_recorded"&&result.tick.status==="duplicate";
  return json(ok||duplicate?200:503,result);
 }catch{return json(503,{status:"unavailable"});}
}
