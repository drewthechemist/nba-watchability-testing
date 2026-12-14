// Offline dry-run pipeline. No credentials, network or public publishing.
import {candidates} from "./candidates.mjs";
import {initialState,tick} from "./queue.mjs";
import {renderPng} from "./png.mjs";
import {createHash} from "node:crypto";
export async function dryRun(state=initialState(),{feeds={},now=Date.now(),enabled=false,renderer=renderPng,linkPolicy="none",monthlyBudget}={}){
 const sent=state.items.filter(x=>x.status==="simulated").map(x=>x.id);
 const proposed=candidates({...feeds,now,sent,linkPolicy});
 // Do not publish queued content absent from the current validated candidate set.
 const current=new Set(proposed.map(c=>c.id));
 const safe=structuredClone(state);
 for(const x of safe.items)if(x.status==="queued"&&!current.has(x.id))x.status="expired";
 const result=tick(safe,{candidates:proposed,now,enabled,monthlyBudget});
 const audit={at:new Date(now).toISOString(),mode:"dry-run",proposed:proposed.map(c=>c.id),reason:result.reason,selected:null,budget:result.budget??null};
 if(!result.selected)return {...result,audit,png:null};
 try{
  const png=await renderer(result.selected);
  audit.selected={id:result.selected.id,kind:result.selected.kind,text:result.selected.text,sha256:createHash("sha256").update(png).digest("hex"),bytes:png.length};
  return {...result,audit,png};
 }catch{
  // Rendering failure must not consume a simulated posting slot or mark an ID sent.
  const held=tick(safe,{candidates:proposed,now,enabled:false,monthlyBudget});
  return {...held,reason:"render-failed",audit:{...audit,reason:"render-failed"},png:null};
 }
}
