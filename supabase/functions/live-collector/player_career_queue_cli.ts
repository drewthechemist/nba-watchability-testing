import {runCareerQueue,type Checkpoint} from "./player_career_queue.ts";
// Explicit operator invocation only. One process per checkpoint; no automatic retries.
if(import.meta.main){
 const [path,rawCap]=Deno.args;
 if(!path||!/^\d+$/.test(rawCap||"")||Number(rawCap)>100)throw Error("Expected checkpoint path and request cap 0–100");
 const key=Deno.env.get("BALLDONTLIE_API_KEY");
 if(!key)throw Error("Missing provider credential");
 const lock=path+".lock";
 const handle=await Deno.open(lock,{createNew:true,write:true});
 try{
 const state=JSON.parse(await Deno.readTextFile(path)) as Checkpoint;
 const save=async(s:Checkpoint)=>{const tmp=path+".tmp";await Deno.writeTextFile(tmp,JSON.stringify(s));await Deno.rename(tmp,path);};
 const result=await runCareerQueue(state,Number(rawCap),save,async url=>{
 const response=await fetch(url,{headers:{Authorization:key},signal:AbortSignal.timeout(20000),redirect:"error"});
 if(!response.ok)throw Error("Provider HTTP "+response.status);
 return response.json();
 });
 console.log(JSON.stringify({requests:result.requests,completed:result.tasks.filter(t=>t.complete).length,total:result.tasks.length}));
 }finally{handle.close();await Deno.remove(lock);}
}
