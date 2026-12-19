// Private editorial endpoint: verified Auth user plus explicit database allowlist.
import {pregameDrafts} from "./pregame_drafts.ts";
import {milestoneDraft,heatingDraft,playerSpotlightDrafts} from "./creative_drafts.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const origin="https://hooptensity.com";
function reply(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{...headers,"Access-Control-Allow-Origin":origin,"Vary":"Origin"}});}
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error("workspace unavailable");return await r.json();
}
export async function handler(req:Request){
 if(req.headers.get("origin")&&req.headers.get("origin")!==origin)return reply(403,{error:"origin"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Vary":"Origin"}});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method"});
 const token=req.headers.get("authorization");
 if(!token?.startsWith("Bearer ")||!env("SUPABASE_ANON_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY"))return reply(401,{error:"unauthorized"});
 try{
 const auth=await fetch(env("SUPABASE_URL")+"/auth/v1/user",{headers:{apikey:env("SUPABASE_ANON_KEY"),Authorization:token},signal:AbortSignal.timeout(5000)});
 if(!auth.ok)return reply(401,{error:"unauthorized"});
 const user=await auth.json();
 if(typeof user.id!=="string"||await rpc("hoop_editorial_authorized",{p_user:user.id})!==true)return reply(403,{error:"not an editor"});
 const w=await rpc("hoop_editorial_workspace",{});
 const now=Date.now(),pregame=w.feeds.find((f:any)=>f.kind==="pregame"),live=w.feeds.find((f:any)=>f.kind==="live");
 const drafts=pregame?pregameDrafts(pregame.payload,now):[];
 const achieved=new Set(w.alerts.filter((a:any)=>a.stage==="achieved").map((a:any)=>[a.game_id,a.player_id,a.milestone].join(":")));
 for(const a of w.alerts){
  const base=[a.game_id,a.player_id,a.milestone].join(":");
  if(a.stage==="watch"&&(achieved.has(base)||now-Date.parse(a.last_seen)>45000||!live||now-Date.parse(live.observed_at)>45000||!live.payload.rankings?.some((g:any)=>g.game_id===a.game_id&&!g.paused)))continue;
  const d=milestoneDraft(a);if(d)drafts.push(d);
 }
 if(live&&now-Date.parse(live.observed_at)>=0&&now-Date.parse(live.observed_at)<=45000){
 for(const g of live.payload.rankings||[]){
  if(g.paused||!Number.isSafeInteger(g.game_id)||!Number.isFinite(g.score)||g.score<85||g.score>100||!Number.isFinite(g.home_score)||!Number.isFinite(g.away_score)||Math.abs(g.home_score-g.away_score)>6)continue;
  const d=heatingDraft(g);if(d)drafts.push(d);
 }
 }
 let context:unknown=[];
 if(live){try{const result=await rpc("hoop_live_season_descriptors",{});context=result?.rows??[];}catch{/* Optional context must never break editorial drafts. */}}
 drafts.push(...playerSpotlightDrafts(live,now,context));
 const ids=[...new Set(drafts.map(d=>d.id))];
 const recorded=ids.length?await rpc("hoop_editorial_published_ids",{p_ids:ids}):[];
 if(!Array.isArray(recorded)||recorded.some((id:unknown)=>typeof id!=="string"||!ids.includes(id)))throw Error("invalid publication lookup");
 const published=new Set<string>(recorded);
 if(req.method==="POST"){
  const raw=await req.text();if(raw.length>2048)return reply(413,{error:"too large"});
  let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:"invalid JSON"});}
  const d=drafts.find(x=>x.id===b?.id);
  if(!d||b.action!=="record_publication"||b.confirmed!==true||typeof b.text!=="string"||!b.text.trim()||b.text.length>600)return reply(400,{error:"invalid or expired draft"});
  if(published.has(d.id))return reply(409,{error:"already recorded"});
  const inserted=await rpc("hoop_editorial_record_publication",{p_user:user.id,p_id:d.id,p_body:b.text});
  return reply(inserted===true?200:409,{recorded:inserted===true});
 }
 return reply(200,{drafts:drafts.filter(d=>!published.has(d.id)),published:w.published,updated_at:new Date(now).toISOString()});
 }catch{return reply(503,{error:"workspace unavailable"});}
}
if(import.meta.main)Deno.serve(handler);
