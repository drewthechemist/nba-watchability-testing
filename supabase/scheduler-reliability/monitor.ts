import type {Slot} from "./schedule.ts";
export type Run={id:number;status:string;conclusion:string|null;head_branch:string;event:string;created_at:string;name?:string;display_title?:string};
export type Tracked={slot:Slot;claimedAt:string;runId?:number};
export type Observation={state:"pending"|"uncertain"|"completed"|"failed";runId?:number;conclusion?:string};
const names={pregame:"pregame-v04.yml",injury:"adaptive-injury-refresh.yml"} as const;
const workflowNames={pregame:"NBA pregame v04 and odds audit",injury:"Adaptive injury refresh"} as const;
export async function observeRun(tracked:Tracked,token:string,transport:typeof fetch=fetch):Promise<Observation>{
 const {slot,runId}=tracked,unknown:Observation={state:"uncertain"};
 if(!token.trim()||!Object.hasOwn(names,slot.kind)||slot.workflow!==names[slot.kind]||!Number.isFinite(Date.parse(tracked.claimedAt)))return unknown;
 // A 204 response lacks an immutable run identifier. Do not bind a merely nearby
 // run to a reservation: a manual dispatch can race us. Hold for reconciliation.
 if(!Number.isSafeInteger(runId)||runId!<=0)return unknown;
 try{
  const response=await transport("https://api.github.com/repos/drewthechemist/nba-watchability-testing/actions/runs/"+runId,{
   method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}
  });
  if(!response.ok)return unknown;
  const r:Run=await response.json();
  if(r.id!==runId||r.head_branch!=="main"||r.event!=="workflow_dispatch"||r.name!==workflowNames[slot.kind]||!Number.isFinite(Date.parse(r.created_at))||Date.parse(r.created_at)<Date.parse(tracked.claimedAt)-5000)return unknown;
  if(["queued","in_progress","waiting","requested","pending"].includes(r.status))return {state:"pending",runId};
  if(r.status!=="completed"||typeof r.conclusion!=="string")return unknown;
  return {state:r.conclusion==="success"?"completed":"failed",runId,conclusion:r.conclusion};
 }catch{return unknown}
}
// A successful GitHub workflow is not sufficient evidence of publication.
// Only a fresh, matching production feed can confirm a full slate was published.
export function pregamePublished(slot:Slot,claimedAt:string,feed:{date?:string;captured_at?:string;complete_remaining_slate?:boolean;model?:string}|null):boolean{
 if(slot.kind!=="pregame"||!feed||feed.complete_remaining_slate!==true||!["v0.4","v0.4-star-v2"].includes(feed.model||"")||feed.date!==slot.key.slice(0,10))return false;
 const a=Date.parse(claimedAt),b=Date.parse(feed.captured_at||"");
 return Number.isFinite(a)&&Number.isFinite(b)&&b>=a;
}
