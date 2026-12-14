// Local single-host control store. Mock credentials only until security review.
import {mkdir,open,readFile,rename,unlink} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
export function controlStore(directory){
 if(typeof directory!=="string"||!directory)throw Error("Invalid directory");
 const path=join(directory,"mock-controls.json");
 return {async transaction(fn){
  await mkdir(directory,{recursive:true,mode:0o700});
  const lock=path+".lock",tmp=path+"."+randomUUID()+".tmp";
  const guard=await open(lock,"wx",0o600);
  try{
   let s;try{s=JSON.parse(await readFile(path,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e;s={version:1,blockedUntil:0}}
   if(s?.version!==1||!Number.isSafeInteger(s.blockedUntil)||s.blockedUntil<0)throw Error("Invalid control state");
   const result=await fn(s);
   if(s.version!==1||!Number.isSafeInteger(s.blockedUntil)||s.blockedUntil<0)throw Error("Invalid control update");
   const out=await open(tmp,"wx",0o600);
   try{await out.writeFile(JSON.stringify(s));await out.sync()}finally{await out.close()}
   await rename(tmp,path);
   const dir=await open(directory,"r");try{await dir.sync()}finally{await dir.close()}
   return result;
  }finally{await unlink(tmp).catch(()=>{});await guard.close();await unlink(lock)}
 }};
}
export function persistentCooldown(store){
 return {async get(){return store.transaction(s=>s.blockedUntil)},async hold(until){
  if(!Number.isSafeInteger(until)||until<0)throw Error("Invalid cooldown");
  return store.transaction(s=>s.blockedUntil=Math.max(s.blockedUntil,until));
 }};
}
