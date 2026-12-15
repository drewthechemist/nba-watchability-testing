import {dueSlot} from "./schedule.ts";
import {dispatch,type Ledger} from "./dispatch.ts";
import {observeRun,pregamePublished,type Tracked} from "./monitor.ts";
type Feed=Parameters<typeof pregamePublished>[2];
export type Active=Tracked&{state:"reserved"|"accepted"|"uncertain"};
export type Store=Ledger&{
 active:()=>Promise<Active|null>;
 enabled:()=>Promise<boolean>;
 injuryDue:()=>Promise<boolean>;
 pregame:()=>Promise<Feed>;
 finish:(key:string,runId:number,success:boolean)=>Promise<boolean>;
};
// Fail closed if either existing collection workflow has unfinished runs.
export async function externalIdle(token:string,transport:typeof fetch):Promise<boolean>{
 try{
  for(const file of ["pregame-v04.yml","adaptive-injury-refresh.yml"]){
   for(const status of ["queued","in_progress","waiting","requested","pending"]){
    const r=await transport("https://api.github.com/repos/drewthechemist/nba-watchability-testing/actions/workflows/"+file+"/runs?branch=main&status="+status+"&per_page=1",{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10"}});
    if(!r.ok)return false;
    const p=await r.json();
    if(p?.total_count!==0||!Array.isArray(p.workflow_runs)||p.workflow_runs.length!==0)return false;
   }
  }
  return true;
 }catch{return false}
}
export async function tick(store:Store,token:string,now:Date,transport:typeof fetch=fetch){
 if(!await store.enabled())return "disabled";
 if(!token.trim())return "missing-credential";
 const active=await store.active();
 if(active){
  if(active.state!=="accepted"||!active.runId)return "reconciliation-required";
  const result=await observeRun(active,token,transport);
  if(result.state==="pending"||result.state==="uncertain")return result.state;
  if(result.state==="completed"&&active.slot.kind==="pregame"&&!pregamePublished(active.slot,active.claimedAt,await store.pregame()))return "publication-pending";
  return await store.finish(active.slot.key,active.runId,result.state==="completed")?(result.state==="completed"?(active.slot.kind==="injury"?"injury-workflow-completed":"pregame-published"):"workflow-failed"):"transition-conflict";
 }
 const slot=dueSlot(now,await store.injuryDue());
 if(!slot)return "not-due";
 if(!await externalIdle(token,transport))return "external-workflow-hold";
 if(slot.kind==="pregame"){
  const start=new Date(now);start.setUTCMinutes(0,0,0);
  if(pregamePublished(slot,start.toISOString(),await store.pregame()))return "slot-already-published";
 }
 const result=await dispatch(slot,true,token,store,transport);
 return result?.state??"not-reserved";
}
