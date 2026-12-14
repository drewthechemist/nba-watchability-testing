import {spawn} from "node:child_process";
import {renderGraphic} from "./graphics.mjs";
export async function renderPng(candidate){
 const svg=renderGraphic(candidate);
 return new Promise((resolve,reject)=>{
  const child=spawn("rsvg-convert",["--format=png"],{stdio:["pipe","pipe","pipe"]});
  const chunks=[];let size=0,stderr="",failed=false;
  const fail=e=>{if(failed)return;failed=true;clearTimeout(timer);child.kill();reject(e)};
  const timer=setTimeout(()=>fail(Error("PNG renderer timed out")),10000);
  child.on("error",fail);child.stdin.on("error",fail);
  child.stdout.on("data",b=>{size+=b.length;if(size>5*1024*1024)fail(Error("PNG exceeds 5 MiB"));else chunks.push(b)});
  child.stderr.on("data",b=>{stderr=(stderr+b.toString()).slice(-2000)});
  child.on("close",code=>{
   clearTimeout(timer);if(failed)return;
   if(code!==0)return reject(Error("PNG conversion failed: "+stderr));
   const b=Buffer.concat(chunks);
   if(b.length<24||b.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||b.toString("ascii",12,16)!=="IHDR"||b.readUInt32BE(16)!==1200||b.readUInt32BE(20)!==675)return reject(Error("Invalid PNG output"));
   resolve(b);
  });
  child.stdin.end(svg);
 });
}
