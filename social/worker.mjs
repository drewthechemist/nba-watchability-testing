// Single-cycle dry-run worker. State, audit and image committed together.
// Requires a durable local directory; no scheduler or X credentials.
import {mkdir,open,readFile,rename,unlink} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {initialState} from "./queue.mjs";
import {dryRun} from "./pipeline.mjs";
import {readFeeds} from "./feed.mjs";
export async function workerCycle({directory,read=readFeeds,config,enabled=false,clock=Date.now,renderer,linkPolicy="none",monthlyBudget}={}){
 if(typeof directory!=="string"||!directory)throw Error("Missing state directory");
 await mkdir(directory,{recursive:true,mode:0o700});
 const path=join(directory,"worker.json"),lock=path+".lock",temp=path+"."+randomUUID()+".tmp";
 const guard=await open(lock,"wx",0o600);
 try{
  let saved;
  try{saved=JSON.parse(await readFile(path,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e;saved={version:1,state:initialState(),audits:[],posts:[]}}
  if(saved.version!==1||saved.state?.version!==1||!Array.isArray(saved.state.items)||!Number.isSafeInteger(saved.state.lastTick)||!Array.isArray(saved.audits)||!Array.isArray(saved.posts))throw Error("Invalid worker storage");
  let snapshot,feedError=false;
  try{snapshot=await read(config)}catch{feedError=true;snapshot={feeds:{},missing:["pregame","live","replay"],invalid:[]}}
  const now=clock();
  const result=await dryRun(saved.state,{feeds:snapshot.feeds,now,enabled:enabled===true&&!feedError,renderer,linkPolicy,monthlyBudget});
  const audit={...result.audit,reason:feedError?"feed-unavailable":result.audit.reason,missing:snapshot.missing,invalid:snapshot.invalid};
  const next={version:1,state:result.state,audits:[...saved.audits,audit],posts:[...saved.posts]};
  if(result.png&&audit.selected)next.posts.push({id:audit.selected.id,at:audit.at,png:result.png.toString("base64"),sha256:audit.selected.sha256});
  // Bound routine audit retention; retain all simulated IDs and images for now.
  next.audits=next.audits.slice(-10000);
  const out=await open(temp,"wx",0o600);
  try{await out.writeFile(JSON.stringify(next));await out.sync()}finally{await out.close()}
  await rename(temp,path);
  const dir=await open(directory,"r");try{await dir.sync()}finally{await dir.close()}
  return {audit,simulated:!!audit.selected};
 }finally{await unlink(temp).catch(()=>{});await guard.close();await unlink(lock)}
}
