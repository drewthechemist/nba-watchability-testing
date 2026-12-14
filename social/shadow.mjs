// Bounded shadow runner: read existing feed only; never imports publisher or X transport.
import {workerCycle} from "./worker.mjs";
import {readFeeds} from "./feed.mjs";
import {setTimeout as sleep} from "node:timers/promises";
import {pathToFileURL} from "node:url";
export async function shadowSession({directory,read,config,clock=Date.now,wait=sleep,durationMs=3600000,intervalMs=15000,signal,log=()=>{}}={}){
 if(typeof directory!=="string"||!directory||typeof read!=="function")throw Error("Explicit shadow configuration required");
 if(!Number.isSafeInteger(durationMs)||durationMs<1000||durationMs>21600000||!Number.isSafeInteger(intervalMs)||intervalMs<15000||intervalMs>300000)throw Error("Invalid session bounds");
 const start=clock(),end=start+durationMs,maxCycles=Math.ceil(durationMs/intervalMs);
 let cycles=0,posts=0,errors=0,consecutiveErrors=0;const reasons={},byKind={};
 while(!signal?.aborted&&clock()<end&&cycles<maxCycles){
  const cycleStart=clock();cycles++;
  const r=await workerCycle({directory,read,config,clock,enabled:true});
  const reason=r.audit.reason;reasons[reason]=(reasons[reason]||0)+1;
  if(r.simulated){posts++;const kind=r.audit.selected.kind;byKind[kind]=(byKind[kind]||0)+1;}
  if(reason==="feed-unavailable"){errors++;consecutiveErrors++}else consecutiveErrors=0;
  log({mode:"shadow",at:r.audit.at,reason,id:r.audit.selected?.id??null});
  if(consecutiveErrors>=5)break;
  const delay=Math.min(end-clock(),Math.max(0,cycleStart+intervalMs-clock()));
  if(delay>0&&cycles<maxCycles&&!signal?.aborted){try{await wait(delay,undefined,{signal})}catch(e){if(!signal?.aborted)throw e;break}}
 }
 return {mode:"shadow",cycles,posts,errors,reasons,byKind,stop:signal?.aborted?"interrupted":consecutiveErrors>=5?"feed-failure-limit":"session-complete",estimatedReadRequests:cycles};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.env.HOOP_SHADOW_ENABLED!=="yes")throw Error("Shadow runner disabled; explicit opt-in required");
 const controller=new AbortController();
 process.once("SIGINT",()=>controller.abort());process.once("SIGTERM",()=>controller.abort());
 try{
  const result=await shadowSession({directory:process.env.HOOP_SHADOW_DIR,read:readFeeds,config:{url:process.env.HOOP_FEED_URL,key:process.env.HOOP_FEED_READ_KEY},durationMs:Number(process.env.HOOP_SHADOW_DURATION_MS??3600000),intervalMs:Number(process.env.HOOP_SHADOW_INTERVAL_MS??15000),signal:controller.signal,log:r=>console.log(JSON.stringify(r))});
  console.log(JSON.stringify(result));
 }catch{console.error("Shadow session stopped safely; inspect local state");process.exitCode=1}
}
