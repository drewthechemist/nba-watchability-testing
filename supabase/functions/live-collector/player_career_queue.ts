import {acquireCareerPage,type CursorState} from "./player_career_acquisition.ts";
export type Checkpoint={version:1;as_of:string;requests:number;tasks:CursorState[]};
export async function runCareerQueue(initial:Checkpoint,cap:number,save:(state:Checkpoint)=>Promise<void>,request:(url:string)=>Promise<unknown>):Promise<Checkpoint>{
 if(initial.version!==1||!Number.isSafeInteger(initial.requests)||initial.requests<0||!Number.isSafeInteger(cap)||cap<0||cap>100||!Array.isArray(initial.tasks))throw Error("Invalid queue");
 const keys=initial.tasks.map(t=>t.player_id+":"+t.season);
 if(new Set(keys).size!==keys.length||initial.tasks.some(t=>t.as_of!==initial.as_of))throw Error("Inconsistent queue");
 let state={...initial,tasks:initial.tasks.slice()};
 for(let i=0;i<state.tasks.length&&state.requests-initial.requests<cap;i++){
 while(!state.tasks[i].complete&&state.requests-initial.requests<cap){
 // Persist the debit BEFORE the network call. A crash may waste a debit, never hide it.
 state={...state,requests:state.requests+1};
 await save(structuredClone(state));
 const next=await acquireCareerPage(state.tasks[i],{remaining:1},request);
 const tasks=state.tasks.slice();tasks[i]=next;
 state={...state,tasks};
 await save(structuredClone(state));
 }
 }
 return state;
}
