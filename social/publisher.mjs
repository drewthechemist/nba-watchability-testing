// Mock-only publishing protocol. No network implementation or live credentials.
// Journal must atomically reserve costs and reject duplicate candidate IDs.
import {estimatedPostCost} from "./budget.mjs";
import {createHash} from "node:crypto";
export async function publishMock({candidate,png,journal,transport,enabled=false,mediaCost,now=Date.now()}={}){
 if(!enabled)return {status:"disabled"};
 if(transport?.mode!=="mock")throw Error("Only mock transport supported");
 if(candidate?.mode!=="dry-run"||typeof candidate.id!=="string"||!candidate.id||typeof candidate.text!=="string"||!candidate.text.trim()||[...candidate.text].length>280)throw Error("Invalid candidate");
 if(!Buffer.isBuffer(png)||png.length<24||png.length>5*1024*1024||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||png.readUInt32BE(16)!==1200||png.readUInt32BE(20)!==675)throw Error("Invalid media");
 if(!Number.isSafeInteger(mediaCost)||mediaCost<0)throw Error("Explicit mock media cost required");
 const cost=estimatedPostCost(candidate.text)+mediaCost;
 const reservation=await journal.reserve({id:candidate.id,cost,now,hash:createHash("sha256").update(png).digest("hex")});
 if(!reservation.allowed)return {status:"blocked",reason:reservation.reason};
 // Reservation remains charged conservatively even on failure. Never retry
 // automatically: an interrupted response cannot prove no post was created.
 let phase="media",result;
 try{
  const media=await transport.upload(png);
  if(media?.status===429)result={status:"rate-limited",phase,retryAfter:media.retryAfter??null};
  else if(media?.status!==200||!/^\d+$/.test(media.id??""))result={status:"held",phase};
  else{
   phase="post";
   const post=await transport.create({text:candidate.text,mediaId:media.id});
   if(post?.status===201&&/^\d+$/.test(post.id??""))result={status:"simulated-published",postId:post.id};
   else if(post?.status===429)result={status:"rate-limited",phase,retryAfter:post.retryAfter??null};
   else result={status:"uncertain",phase};
  }
 }catch{result={status:"uncertain",phase}}
 await journal.finish(candidate.id,result);
 return result;
}
// In-memory journal for tests only; production requires transactional durable storage.
export function mockJournal({limit=10000000}={}){
 const entries=new Map();let spent=0;
 return {entries,get spent(){return spent},async reserve(r){
  if(entries.has(r.id))return {allowed:false,reason:"duplicate-or-unresolved"};
  if(!Number.isSafeInteger(r.cost)||r.cost<0||spent+r.cost>limit)return {allowed:false,reason:"budget"};
  entries.set(r.id,{...r,status:"reserved"});spent+=r.cost;return {allowed:true};
 },async finish(id,result){const entry=entries.get(id);if(!entry||entry.status!=="reserved")throw Error("Invalid reservation");entries.set(id,{...entry,...result})}};
}
