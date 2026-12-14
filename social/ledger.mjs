// Durable mock publication ledger, single host/local durable filesystem only.
// Never releases a reservation automatically, even after an uncertain result.
import {mkdir,open,readFile,rename,unlink} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {DEFAULT_BUDGET} from "./budget.mjs";
const month=t=>new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit"}).format(t);
const statuses=new Set(["reserved","simulated-published","uncertain","held","rate-limited","reconciled-published","reconciled-not-published"]);
function validate(s){
 if(s?.version!==1||!Array.isArray(s.entries))throw Error("Invalid ledger");
 const ids=new Set();
 for(const e of s.entries){
  if(typeof e.id!=="string"||!e.id||ids.has(e.id)||!Number.isSafeInteger(e.cost)||e.cost<0||!Number.isSafeInteger(e.now)||!statuses.has(e.status)||!/^[a-f0-9]{64}$/.test(e.hash))throw Error("Invalid ledger entry");
  ids.add(e.id);
 }
 return s;
}
export function durableJournal({directory,limit=DEFAULT_BUDGET}={}){
 if(typeof directory!=="string"||!directory||!Number.isSafeInteger(limit)||limit<0)throw Error("Invalid ledger config");
 const path=join(directory,"publication-ledger.json");
 async function transaction(fn){
  await mkdir(directory,{recursive:true,mode:0o700});
  const lock=path+".lock",temp=path+"."+randomUUID()+".tmp";
  const guard=await open(lock,"wx",0o600);
  try{
   let s;try{s=validate(JSON.parse(await readFile(path,"utf8")))}catch(e){if(e.code!=="ENOENT")throw e;s={version:1,entries:[]}}
   const result=await fn(s);
   validate(s);
   const out=await open(temp,"wx",0o600);
   try{await out.writeFile(JSON.stringify(s));await out.sync()}finally{await out.close()}
   await rename(temp,path);
   const dir=await open(directory,"r");try{await dir.sync()}finally{await dir.close()}
   return result;
  }finally{await unlink(temp).catch(()=>{});await guard.close();await unlink(lock)}
 }
 return {
  async reserve(r){return transaction(s=>{
   if(typeof r?.id!=="string"||!r.id||!Number.isSafeInteger(r.cost)||r.cost<0||!Number.isSafeInteger(r.now)||!/^[a-f0-9]{64}$/.test(r.hash))throw Error("Invalid reservation");
   if(s.entries.some(e=>e.id===r.id))return {allowed:false,reason:"duplicate-or-unresolved"};
   // A global unresolved hold prevents further requests until reviewed.
   if(s.entries.some(e=>e.status==="reserved"||e.status==="uncertain"))return {allowed:false,reason:"unresolved-publication"};
   const spent=s.entries.filter(e=>month(e.now)===month(r.now)).reduce((a,e)=>a+e.cost,0);
   if(!Number.isSafeInteger(spent+r.cost)||spent+r.cost>limit)return {allowed:false,reason:"budget"};
   s.entries.push({id:r.id,cost:r.cost,now:r.now,hash:r.hash,status:"reserved"});
   return {allowed:true};
  })},
  async finish(id,result){return transaction(s=>{
   const e=s.entries.find(e=>e.id===id);
   if(!e||e.status!=="reserved"||!["simulated-published","uncertain","held","rate-limited"].includes(result?.status))throw Error("Invalid completion");
   if(result.status==="simulated-published"&&!/^\d+$/.test(result.postId??""))throw Error("Invalid mock post ID");
   e.status=result.status;
   if(result.postId)e.postId=result.postId;
   if(result.phase)e.phase=result.phase;
   if(result.retryAfter!=null)e.retryAfter=result.retryAfter;
  })},
  async reconcile({id,outcome,evidence,now,postId}={}){return transaction(s=>{
   const e=s.entries.find(e=>e.id===id);
   if(!e||!["reserved","uncertain"].includes(e.status)||!["published","not-published"].includes(outcome)||typeof evidence!=="string"||!evidence.trim()||!Number.isSafeInteger(now)||now<e.now)throw Error("Invalid reconciliation");
   if(outcome==="published"&&!/^\d+$/.test(postId??""))throw Error("Post ID required");
   e.status="reconciled-"+outcome;e.reconciliation={evidence,now};
   if(postId)e.postId=postId;
   // Keep original ID blocked and cost charged, regardless of outcome.
   return {status:e.status};
  })},
  async inspect(now){return transaction(s=>({entries:structuredClone(s.entries),spent:s.entries.filter(e=>month(e.now)===month(now)).reduce((a,e)=>a+e.cost,0),limit,unresolved:s.entries.filter(e=>["reserved","uncertain"].includes(e.status)).map(e=>e.id)}))}
 };
}
