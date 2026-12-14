// Integrated mock-only cycle. All external responses must be explicitly injected.
// A selected dry-run candidate is consumed even if mock publishing fails:
// no automatic retries or replay of stale content after crashes.
import {mkdir,open,readFile,unlink} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {workerCycle} from "./worker.mjs";
import {durableJournal} from "./ledger.mjs";
import {controlStore,persistentCooldown} from "./controls.mjs";
import {tokenManager} from "./oauth.mjs";
import {testXTransport} from "./x-transport.mjs";
import {publishMock} from "./publisher.mjs";
export async function operationalCycle({directory,read,fetcher,clientId,clock=Date.now,enabled=false,mediaCost,monthlyBudget=10000000}={}){
 if(!enabled)return {status:"disabled"};
 if(typeof directory!=="string"||!directory||typeof read!=="function"||typeof fetcher!=="function"||!Number.isSafeInteger(mediaCost)||mediaCost<0)throw Error("Explicit mock configuration required");
 await mkdir(directory,{recursive:true,mode:0o700});
 const path=join(directory,"operational.lock"),guard=await open(path,"wx",0o600);
 try{
  const journal=durableJournal({directory,limit:monthlyBudget});
  const controls=controlStore(directory),cooldown=persistentCooldown(controls);
  const now=clock(),ledger=await journal.inspect(now);
  if(ledger.unresolved.length)return {status:"held",reason:"unresolved-publication"};
  if(await cooldown.get()>now)return {status:"held",reason:"rate-limit"};
  if(await controls.transaction(s=>!!(s.authHold||s.refreshPending)))return {status:"held",reason:"authentication"};
  if(ledger.spent>=monthlyBudget)return {status:"held",reason:"budget"};
  const result=await workerCycle({directory,read,clock,enabled:true,monthlyBudget});
  if(!result.simulated)return {status:"idle",reason:result.audit.reason};
  const selected=result.audit.selected;
  const saved=JSON.parse(await readFile(join(directory,"worker.json"),"utf8"));
  const image=saved.posts.find(p=>p.id===selected.id);
  if(!image||image.sha256!==selected.sha256)throw Error("Missing selected image");
  const png=Buffer.from(image.png,"base64");
  if(createHash("sha256").update(png).digest("hex")!==selected.sha256)throw Error("Image integrity failure");
  // Never send a mock live alert if rendering/storage has consumed its freshness window.
  if(["must-tune-in","player-spotlight"].includes(selected.kind)&&clock()-Date.parse(result.audit.at)>15000)return {status:"held",reason:"processing-delay",id:selected.id};
  const manager=tokenManager({store:controls,fetcher,clientId,clock});
  const transport=testXTransport({fetcher,getToken:manager.getToken,cooldown,clock});
  const publication=await publishMock({candidate:{id:selected.id,text:selected.text,mode:"dry-run"},png,journal,transport,enabled:true,mediaCost,now:clock()});
  return {id:selected.id,...publication};
 }finally{await guard.close();await unlink(path)}
}
