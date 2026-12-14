// Single-worker dry-run queue. No X calls. Persist state on a durable volume.
import {readFile,rename,open,unlink} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {budgetDecision,DEFAULT_BUDGET} from "./budget.mjs";
const day=t=>new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(t);
const limits={ "watch-guide":1,"instant-classic":1 };
const liveKinds=new Set(["must-tune-in","player-spotlight"]);
const kinds=new Set([...Object.keys(limits),...liveKinds]);
const ttl={"watch-guide":600000,"instant-classic":3600000,"must-tune-in":45000,"player-spotlight":45000};
const priority=c=>c.kind==="player-spotlight"&&(/^(?:[6-9]\d|1\d\d) POINTS$|^FOUR DOUBLE-DIGIT CATEGORIES$/.test(c.graphic?.achievement||""))?100:c.kind==="must-tune-in"?80:c.kind==="player-spotlight"?70:c.kind==="watch-guide"?60:20;
export function initialState(){return {version:1,items:[],lastTick:0}}
export function tick(state,{candidates=[],now=Date.now(),enabled=false,monthlyBudget=DEFAULT_BUDGET}={}){
 if(!Number.isSafeInteger(now)||now<state.lastTick)throw Error("Non-monotonic clock");
 if(state.version!==1||!Array.isArray(state.items))throw Error("Invalid queue state");
 const items=structuredClone(state.items),ids=new Set(items.map(x=>x.id));
 for(const item of items)if(item.status==="queued"&&now>=item.expiresAt)item.status="expired";
 // Re-observation refreshes queued content only; never refresh a completed ID.
 for(const c of candidates){
  if(!c||!kinds.has(c.kind)||c.mode!=="dry-run"||typeof c.id!=="string"||!c.id||typeof c.text!=="string"||[...c.text].length>280)continue;
  const old=items.find(x=>x.id===c.id);
  if(old){if(old.status==="queued"||old.status==="expired"){old.candidate=structuredClone(c);old.expiresAt=now+ttl[c.kind];old.status="queued"}continue;}
  if(ids.has(c.id))continue;
  ids.add(c.id);items.push({id:c.id,candidate:structuredClone(c),createdAt:now,expiresAt:now+ttl[c.kind],status:"queued"});
 }
 const next={version:1,items,lastTick:now};
 if(!enabled)return {state:next,selected:null,reason:"kill-switch"};
 const sent=items.filter(x=>x.status==="simulated");
 const today=sent.filter(x=>day(x.sentAt)===day(now));
 if(today.length>=15)return {state:next,selected:null,reason:"daily-cap"};
 const lastLive=Math.max(-Infinity,...sent.filter(x=>liveKinds.has(x.candidate.kind)).map(x=>x.sentAt));
 const lastAny=Math.max(-Infinity,...sent.map(x=>x.sentAt));
 const eligible=items.filter(x=>x.status==="queued"&&now<x.expiresAt&&(!limits[x.candidate.kind]||today.filter(s=>s.candidate.kind===x.candidate.kind).length<limits[x.candidate.kind])&&(!liveKinds.has(x.candidate.kind)||now-lastLive>=300000||(priority(x.candidate)===100&&now-lastLive>=60000))&&now-lastAny>=60000);
 eligible.sort((a,b)=>priority(b.candidate)-priority(a.candidate)||a.createdAt-b.createdAt||a.id.localeCompare(b.id));
 const chosen=eligible[0];if(!chosen)return {state:next,selected:null,reason:"no-eligible-post"};
 const budget=budgetDecision(items,chosen.candidate.text,now,monthlyBudget);
 if(!budget.allowed)return {state:next,selected:null,reason:"monthly-budget",budget};
 chosen.status="simulated";chosen.sentAt=now;chosen.estimatedCost=budget.next;
 return {state:next,selected:structuredClone(chosen.candidate),reason:"dry-run",budget};
}
// Fail closed on corruption or concurrent worker. A crashed worker leaves a lock
// requiring operator inspection; never auto-remove a potentially active lock.
export async function persistentTick(path,options){
 const lock=path+".lock";const handle=await open(lock,"wx",0o600);
 const temp=path+"."+randomUUID()+".tmp";
 try{
  let state;try{state=JSON.parse(await readFile(path,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e;state=initialState()}
  const result=tick(state,options);
  const out=await open(temp,"wx",0o600);
  try{await out.writeFile(JSON.stringify(result.state));await out.sync()}finally{await out.close()}
  await rename(temp,path);
  return result;
 }finally{await unlink(temp).catch(()=>{});await handle.close();await unlink(lock)}
}
