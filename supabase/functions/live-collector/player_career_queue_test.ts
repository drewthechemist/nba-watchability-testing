import {runCareerQueue,type Checkpoint} from "./player_career_queue.ts";
const initial:Checkpoint={version:1,as_of:"2026-12-19",requests:0,tasks:[{player_id:1,season:2026,as_of:"2026-12-19",cursor:null,complete:false,rows:[]}]};
Deno.test("persist request debit before fetching and resume after failure",async()=>{
 let saved=structuredClone(initial),failed=false;
 const save=async(s:Checkpoint)=>{saved=s;};
 try{await runCareerQueue(initial,1,save,async()=>{if(saved.requests!==1)throw Error("missing debit");throw Error("interrupted");});}catch{failed=true;}
 if(!failed||saved.requests!==1||saved.tasks[0].complete)throw Error("lost checkpoint");
 const result=await runCareerQueue(saved,1,save,async()=>({data:[],meta:{next_cursor:null}}));
 if(result.requests!==2||!result.tasks[0].complete)throw Error("resume failed");
 await runCareerQueue(result,1,save,async()=>{throw Error("completed task requested again");});
});
Deno.test("zero request budget leaves queue unchanged",async()=>{const r=await runCareerQueue(initial,0,async()=>{throw Error("unexpected write");},async()=>{throw Error("unexpected request");});if(r.requests!==0)throw Error("budget");});
Deno.test("duplicate tasks rejected before network",async()=>{let rejected=false;try{await runCareerQueue({...initial,tasks:[...initial.tasks,...initial.tasks]},1,async()=>{},async()=>{throw Error("unexpected request");});}catch(e){rejected=String(e).includes("Inconsistent queue");}if(!rejected)throw Error("duplicate accepted");});
