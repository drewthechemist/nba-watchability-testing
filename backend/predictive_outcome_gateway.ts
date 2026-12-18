// Dedicated publishing boundary: never accepts live feeds or arbitrary database operations.
const obj=(x:unknown):x is Record<string,any>=>typeof x==="object"&&x!==null&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const number=(x:unknown,min:number,max:number)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max;
const timestamp=(x:unknown)=>typeof x==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const day=(n:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(n));
const dateonly=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const LEGACY="v0.4", PREMIUM="v0.4-star-v2";
const contribution=(p:number,m:string)=>m===PREMIUM?30*Math.pow(Math.max(0,p)/30,1.7):p;
const component=(raw:number,m:string)=>{if(m===LEGACY)return Math.max(0,Math.min(100,raw/1.5));const x=Math.max(0,raw/1.5673282791386365);return x<=90?x:90-10*Math.expm1(-(x-90)/10);};
function validateAttribution(r:any,model:string){
 const a=r.star_attribution;if(a===undefined||a===null)return true;
 if(!exact(a,["component_score","combined_rating_loss","players"])||!number(a.component_score,0,100)||a.component_score!==r.components.star_availability||!number(a.combined_rating_loss,0,100)||r.coverage_weight<20||!Array.isArray(a.players)||a.players.length!==4)return false;
 const ids=new Set(),teams=r.matchup.split(" @ "),statuses:Record<string,number>={not_listed:1,available:1,out:0,injured:0,questionable:.5,doubtful:.15,probable:.85};
 for(const p of a.players){
  if(!exact(p,["player_id","name","team","status","production","availability_factor","weighted_production","marginal_rating_loss"])||!Number.isSafeInteger(p.player_id)||p.player_id<=0||ids.has(p.player_id)||!teams.includes(p.team)||typeof p.name!=="string"||!p.name.trim()||p.name.length>100||/[\x00-\x1f]/.test(p.name)||typeof p.status!=="string"||!Object.hasOwn(statuses,p.status)||p.availability_factor!==statuses[p.status]||!number(p.production,-200,200)||!number(p.weighted_production,-200,model===PREMIUM?800:200)||Math.abs(p.weighted_production-contribution(p.production,model)*p.availability_factor)>(model===PREMIUM?.0004:.0002)||!number(p.marginal_rating_loss,0,100))return false;
  ids.add(p.player_id);
 }
 if(new Set(teams).size!==2||teams.some((t:string)=>a.players.filter((p:any)=>p.team===t).length!==2))return false;
 const raw=a.players.reduce((s:number,p:any)=>s+contribution(p.production,model)*p.availability_factor,0),current=component(raw,model),scale=20/r.coverage_weight;
 if(Math.abs(current-a.component_score)>.051||Math.abs(a.combined_rating_loss-Math.max(0,component(a.players.reduce((s:number,p:any)=>s+contribution(p.production,model),0),model)-current)*scale)>.011)return false;
 return a.players.every((p:any)=>Math.abs(p.marginal_rating_loss-Math.max(0,component(raw+contribution(p.production,model)*(1-p.availability_factor),model)-current)*scale)<=.011);
}
export function validate(kind:string,p:any,now=Date.now(),injuryRefresh=false){
 const pre=kind==="pregame";
 if(!pre&&kind!=="replay")return false;
 if(!exact(p,["schema","captured_at","model","predictions",...(pre?["date","complete_remaining_slate"]:[])])||p.schema!==1||!(pre?[LEGACY,PREMIUM]:["replay-v0.1"]).includes(p.model))return false;
 const at=timestamp(p.captured_at),age=now-at;
 if(!Number.isFinite(age)||age< -5000||age>(pre?86400000:172800000))return false;
 const eastern=day(at);
 if(pre&&(p.date!==eastern||eastern!==day(now)||typeof p.complete_remaining_slate!=="boolean"))return false;
 if(!Array.isArray(p.predictions)||p.predictions.length>200||(pre&&p.predictions.length&&!p.complete_remaining_slate))return false;
 const ids=new Set();
 for(const r of p.predictions){
  if(!exact(r,["game_id","matchup","score","coverage_weight",...(pre?["tipoff","components","injury_notes","injury_observed_at",...(obj(r)&&Object.hasOwn(r,"star_attribution")?["star_attribution"]:[])]:["date"])]))return false;
  if(!Number.isSafeInteger(r.game_id)||r.game_id<=0||ids.has(r.game_id)||typeof r.matchup!=="string"||! /^[A-Z]{2,4} @ [A-Z]{2,4}$/.test(r.matchup)||!number(r.score,0,100)||!Number.isInteger(r.coverage_weight)||!number(r.coverage_weight,1,100))return false;
  ids.add(r.game_id);
  if(!pre){
   if(!dateonly(r.date)||r.date>=eastern||Date.parse(eastern)-Date.parse(r.date)>7*86400000)return false;
   continue;
  }
  if(!(timestamp(r.tipoff)>at)||day(timestamp(r.tipoff))!==eastern)return false;
  const required=["competitive","quality","form","close_tendency"],allowed=[...required,"market_competitiveness","star_availability","pace_proxy"];
  if(!obj(r.components)||!required.every(k=>Object.hasOwn(r.components,k))||Object.entries(r.components).some(([k,v])=>!allowed.includes(k)||!number(v,0,100)))return false;
  if(!validateAttribution(r,p.model))return false;
  const observed=timestamp(r.injury_observed_at);
  if(!Number.isFinite(observed)||observed>(injuryRefresh?Math.min(now+5000,timestamp(r.tipoff)-1):at)||!Array.isArray(r.injury_notes)||r.injury_notes.length>4)return false;
  for(const n of r.injury_notes){
   if(!exact(n,["name","team","status","source","observed_at","game_specific"])||n.game_specific!==false||n.source!=="BALLDONTLIE injury feed"||!["out","questionable","doubtful","probable","injured"].includes(n.status)||!r.matchup.split(" @ ").includes(n.team)||typeof n.name!=="string"||!n.name.trim()||n.name.length>100||/[\x00-\x1f]/.test(n.name)||timestamp(n.observed_at)!==observed)return false;
  }
 }
 return new TextEncoder().encode(JSON.stringify(p)).length<250000;
}
// Compare JSON semantically, independent of object key order.
function canonical(x:any):string{
 if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";
 if(obj(x))return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
 return JSON.stringify(x);
}
const same=(a:any,b:any)=>canonical(a)===canonical(b);
const omit=(o:any,keys:string[])=>Object.fromEntries(Object.entries(o).filter(([k])=>!keys.includes(k)));
export function validateRefresh(before:any,after:any,now=Date.now()){
 if(!validate("pregame",before,now,true)||!validate("pregame",after,now,true)||before.complete_remaining_slate!==true||
 !same(omit(before,["predictions"]),omit(after,["predictions"]))||before.predictions.length!==after.predictions.length)return false;
 const old=new Map<number,any>(before.predictions.map((r:any)=>[r.game_id,r]));
 let changes=0;
 for(const r of after.predictions){
  const prior=old.get(r.game_id);if(!prior)return false;
  if(same(r,prior))continue;
  const keys=["score","components","star_attribution","injury_notes","injury_observed_at"];
  if(!same(omit(r,keys),omit(prior,keys))||!same(omit(r.components,["star_availability"]),omit(prior.components,["star_availability"])))return false;
  const t=timestamp(r.injury_observed_at);
  if(t<=timestamp(prior.injury_observed_at)||t>now+5000||timestamp(r.tipoff)<=now||t>=timestamp(r.tipoff))return false;
  if(!r.star_attribution||!prior.star_attribution)return false;
  const identity=(a:any)=>a.players.map((p:any)=>[p.player_id,p.name,p.team,p.production]).sort((a:any,b:any)=>a[0]-b[0]);
  if(!same(identity(r.star_attribution),identity(prior.star_attribution)))return false;
  // Rounding tolerance for the published tenth-point component and rating.
  const expectedDelta=(r.components.star_availability-prior.components.star_availability)*20/r.coverage_weight;
  if(Math.abs(r.score-prior.score-expectedDelta)>.151)return false;
  for(const p of r.star_attribution.players){
   const oldPlayer=prior.star_attribution.players.find((q:any)=>q.player_id===p.player_id);
   if(oldPlayer.availability_factor<1&&p.status==="not_listed")return false;
  }
  changes++;
 }
 return changes>0;
}
export function validatePlan(p:any,now=Date.now()){
 if(!exact(p,["schema","service_date","observed_at","first_tip","last_tip","game_count"])||p.schema!==1||!dateonly(p.service_date)||p.service_date!==day(now)||!Number.isInteger(p.game_count)||!number(p.game_count,0,15))return false;
 const at=timestamp(p.observed_at);
 if(!Number.isFinite(at)||at>now||now-at>64800000||day(at)!==p.service_date)return false;
 if(p.game_count===0)return p.first_tip===null&&p.last_tip===null;
 const first=timestamp(p.first_tip),last=timestamp(p.last_tip);
 return Number.isFinite(first)&&Number.isFinite(last)&&first<=last&&day(first)===p.service_date&&day(last)===p.service_date;
}
const env=(k:string)=>Deno.env.get(k)||"";
async function equalSecret(a:string,b:string){
 const enc=new TextEncoder();
 const x=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(a)));
 const y=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(b)));
 let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
const reply=(status:number,body:unknown)=>Response.json(body,{status});
export async function handle(req:Request,getEnv=env,send=fetch,now=Date.now()){
 if(req.method!=="POST")return reply(405,{error:"method"});
 const secret=getEnv("HOOP_PUBLISH_SECRET"),provided=req.headers.get("x-publish-secret")||"";
 if(secret.length<32||provided.length>512||!await equalSecret(secret,provided))return reply(401,{error:"unauthorized"});
 try{
  // Stream limit avoids loading arbitrary large request bodies.
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"body"});
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>510000){await reader.cancel();return reply(413,{error:"size"});}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  const b=JSON.parse(new TextDecoder().decode(bytes));
  if(exact(b,["predictive_context","dry_run"])||exact(b,["predictive_outcomes","dry_run"])){
   if(typeof b.dry_run!=="boolean")return reply(400,{error:"invalid dry run"});
   const context=Object.hasOwn(b,"predictive_context");
   if(context&&b.predictive_context!==true)return reply(400,{error:"invalid context"});
   if(!context){
    const games=b.predictive_outcomes;
    if(!Array.isArray(games)||games.length>200||new Set(games.map((g:any)=>g?.game_id)).size!==games.length)return reply(400,{error:"invalid games"});
    for(const g of games){
     if(!exact(g,["game_id","date","player_count","outcomes","missing_alerted_players"])||!Number.isSafeInteger(g.game_id)||g.game_id<=0||!dateonly(g.date)||g.date>=day(now)||!Number.isInteger(g.player_count)||g.player_count<10||g.player_count>40||!Array.isArray(g.outcomes)||g.outcomes.length>g.player_count||!Array.isArray(g.missing_alerted_players)||g.missing_alerted_players.length>40)return reply(400,{error:"invalid game"});
     if(new Set(g.outcomes.map((p:any)=>p?.player_id)).size!==g.outcomes.length||g.outcomes.some((p:any)=>!exact(p,["player_id","final_points"])||!Number.isSafeInteger(p.player_id)||p.player_id<=0||!Number.isSafeInteger(p.final_points)||p.final_points<0||p.final_points>200)||g.missing_alerted_players.some((id:any)=>!Number.isSafeInteger(id)||id<=0||g.outcomes.some((p:any)=>p.player_id===id)))return reply(400,{error:"invalid player outcomes"});
    }
   }
   if(b.dry_run)return reply(200,{status:"validated"});
   const key=getEnv("SUPABASE_SERVICE_ROLE_KEY"),base=getEnv("SUPABASE_URL");
   if(!key||!base)return reply(503,{error:"configuration"});
   const rpc=context?"hoop_predictive_outcome_context":"hoop_predictive_outcome_ingest";
   const r=await send(base+"/rest/v1/rpc/"+rpc,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(context?{}:{p_games:b.predictive_outcomes}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return reply(503,{error:"predictive evaluation unavailable"});
   const result=await r.json();
   if(context&&!Array.isArray(result)||!context&&result!==b.predictive_outcomes.length)return reply(503,{error:"unexpected predictive result"});
   return reply(200,context?{status:"context",games:result}:{status:"ingested",games:result});
  }
  if(exact(b,["injury_refresh","dry_run"])){
   const f=b.injury_refresh;
   if(typeof b.dry_run!=="boolean"||!exact(f,["expected","updated"])||!validateRefresh(f.expected,f.updated,now))return reply(400,{error:"invalid injury refresh"});
   if(b.dry_run)return reply(200,{status:"validated"});
   if(getEnv("HOOP_INJURY_WRITES")!=="true")return reply(403,{error:"injury writes disabled"});
   const key=getEnv("SUPABASE_SERVICE_ROLE_KEY"),base=getEnv("SUPABASE_URL");
   if(!key||!base)return reply(503,{error:"configuration"});
   const r=await send(base+"/rest/v1/rpc/hoop_publish_injury_refresh",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_expected:f.expected,p_updated:f.updated}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return reply(503,{error:"injury publication failed"});
   const result=await r.json();if(!["published","unchanged","conflict"].includes(result))return reply(503,{error:"unexpected result"});
   return reply(result==="conflict"?409:200,{status:result});
  }
  if(exact(b,["operating_plan","dry_run"])){
   if(typeof b.dry_run!=="boolean"||!validatePlan(b.operating_plan,now))return reply(400,{error:"invalid operating plan"});
   if(b.dry_run)return reply(200,{status:"validated",games:b.operating_plan.game_count});
   if(getEnv("HOOP_PLAN_WRITES")!=="true")return reply(403,{error:"plan writes disabled"});
   const key=getEnv("SUPABASE_SERVICE_ROLE_KEY"),base=getEnv("SUPABASE_URL");
   if(!key||!base)return reply(503,{error:"configuration"});
   const p=b.operating_plan;
   const r=await send(base+"/rest/v1/rpc/hoop_publish_operating_plan",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_date:p.service_date,p_observed:p.observed_at,p_first:p.first_tip,p_last:p.last_tip,p_count:p.game_count}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return reply(503,{error:"plan publication failed"});
   const result=await r.json();if(!["published","unchanged"].includes(result))return reply(503,{error:"unexpected result"});
   return reply(200,{status:result});
  }
  if(!exact(b,["pregame","replay","dry_run"])||typeof b.dry_run!=="boolean"||!validate("pregame",b.pregame,now)||!validate("replay",b.replay,now)||timestamp(b.pregame.captured_at)!==timestamp(b.replay.captured_at))return reply(400,{error:"invalid feeds"});
  if(b.dry_run)return reply(200,{status:"validated",pregame:b.pregame.predictions.length,replay:b.replay.predictions.length});
  if(getEnv("HOOP_PUBLISH_WRITES")!=="true")return reply(403,{error:"writes disabled"});
  const key=getEnv("SUPABASE_SERVICE_ROLE_KEY"),base=getEnv("SUPABASE_URL");
  if(!key||!base)return reply(503,{error:"configuration"});
  const r=await send(base+"/rest/v1/rpc/hoop_publish_pair",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_pregame:b.pregame,p_replay:b.replay}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)return reply(503,{error:"publication failed"});
  return reply(200,{status:"published",result:await r.json()});
 }catch{return reply(400,{error:"request failed"});}
}
if(import.meta.main)Deno.serve(req=>handle(req));
