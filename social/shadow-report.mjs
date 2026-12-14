// Export reviewable shadow artifacts, never credentials or raw feed payloads.
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
export async function exportReview(source,destination){
 const state=JSON.parse(await readFile(join(source,"worker.json"),"utf8"));
 if(state.version!==1||!Array.isArray(state.audits)||!Array.isArray(state.posts))throw Error("Invalid shadow state");
 const reasons={},byKind={},posts=[];
 await mkdir(destination,{recursive:true});
 for(const a of state.audits){
  reasons[a.reason]=(reasons[a.reason]||0)+1;
  if(!a.selected)continue;
  const p=state.posts.find(x=>x.id===a.selected.id);
  if(!p)throw Error("Missing image");
  const png=Buffer.from(p.png,"base64"),hash=createHash("sha256").update(png).digest("hex");
  if(hash!==a.selected.sha256||hash!==p.sha256)throw Error("Image integrity failure");
  const file=String(posts.length+1).padStart(3,"0")+".png";
  await writeFile(join(destination,file),png);
  byKind[a.selected.kind]=(byKind[a.selected.kind]||0)+1;
  posts.push({id:a.selected.id,kind:a.selected.kind,at:a.at,text:a.selected.text,image:file,sha256:hash,estimatedPostCostMicrodollars:a.budget?.next??null});
 }
 const report={mode:"shadow",notForPublication:true,cycles:state.audits.length,reasons,byKind,totalPosts:posts.length,posts};
 await writeFile(join(destination,"report.json"),JSON.stringify(report,null,2));
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await exportReview(process.argv[2],"social-shadow-review")}catch(e){if(e.code!=="ENOENT")throw e;console.log("No shadow state available")}
}
