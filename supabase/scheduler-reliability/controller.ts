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
 const result=await dispatch(slot,true,token,store,transport);
 return result?.state??"not-reserved";
}
