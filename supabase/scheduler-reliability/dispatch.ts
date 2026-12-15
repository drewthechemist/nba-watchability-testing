import type {Slot} from "./schedule.ts";
export type Outcome={state:"accepted"|"uncertain"|"rejected";runId?:number;status?:number};
export type Ledger={reserve:(slot:Slot)=>Promise<boolean>;record:(slot:Slot,outcome:Outcome)=>Promise<void>};
const workflows={pregame:"pregame-v04.yml",injury:"adaptive-injury-refresh.yml"} as const;
export async function dispatch(slot:Slot,enabled:boolean,token:string,ledger:Ledger,transport:typeof fetch=fetch):Promise<Outcome|null>{
 if(enabled!==true||!token.trim()||!Object.hasOwn(workflows,slot.kind)||slot.workflow!==workflows[slot.kind])return null;
 if(!await ledger.reserve(slot))return null;
 let outcome:Outcome={state:"uncertain"};
 try{
  const response=await transport("https://api.github.com/repos/drewthechemist/nba-watchability-testing/actions/workflows/"+workflows[slot.kind]+"/dispatches",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
   headers:{"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2026-03-10"},
   body:JSON.stringify(slot.kind==="pregame"?{ref:"main",inputs:{scheduler_dispatch:true}}:{ref:"main"})
  });
  const status=response.status;
  if(status===204)outcome={state:"accepted",status};
  else if(status===200||status===201){
   // A response body is optional; never infer rejection from a malformed body.
   let runId:number|undefined;try{const p=await response.json();if(Number.isSafeInteger(p.workflow_run_id)&&p.workflow_run_id>0)runId=p.workflow_run_id}catch{}
   outcome={state:"accepted",status,...(runId?{runId}:{})};
  }else if([400,401,403,404,422].includes(status))outcome={state:"rejected",status};
  else outcome={state:"uncertain",status};
 }catch{/* transport ambiguity deliberately remains uncertain */}
 // On recording failure, the durable reservation remains and blocks retries.
 await ledger.record(slot,outcome);
 return outcome;
}
