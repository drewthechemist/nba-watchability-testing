import {playerLeaderboard} from "./player_leaderboard.ts";
import {runPredictiveShadow} from "./predictive_shadow_runner.ts";
import {editorialEvents} from "./editorial_events.ts";
import { momentum, type History } from "./momentum.ts";
import {combinedRankings} from "./combined_rankings.ts";
// Draft Edge Function; no schedule or deployment enabled.
const env=(k:string)=>Deno.env.get(k)||"";
const response=(status:number,body:unknown)=>Response.json(body,{status});
function clock(v:unknown,period?:number):number|null{
  if(typeof v!=="string")return null;
  const q=v.match(/^\s*Q([1-4])\s+(.+?)\s*$/);
  if(q){if(period!==undefined&&Number(q[1])!==period)return null;v=q[2];}
  let m=(v as string).match(/^\s*(\d{0,2}):(\d{2}(?:\.\d+)?)\s*$/);
  if(m&&Number(m[2])<60)return Number(m[1]||0)*60+Number(m[2]);
  m=(v as string).match(/^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/);
  return m&&Number(m[2])<60?Number(m[1]||0)*60+Number(m[2]):null;
}
type Game={id:number;status?:string;status_state?:string;postponed?:boolean;period:number;time:string;datetime?:string;home_team_score:number;visitor_team_score:number;home_team:{abbreviation:string};visitor_team:{abbreviation:string}};
const clamp=(x:number)=>Math.max(0,Math.min(100,x));
function breakLabel(g:Game):string|null{
 const p=g.period, s=(g.status||"")+" "+(g.time||""), c=clock(g.time,p);
 if(!Number.isInteger(p)||p<1)return null;
 if(/\bhalf(?:time)?\b/i.test(s))return "Halftime";
 if(c===0||/\bend(?:\s+of)?\s+(?:q[1-4]|quarter|[1-4](?:st|nd|rd|th)|ot|overtime)|\bquarter break\b|\bend period\b/i.test(s)){
  if(p===2)return "Halftime";
  if(p>=4)return g.home_team_score===g.visitor_team_score?"Overtime pending":"Awaiting final";
  return "End of Q"+p;
 }
 return null;
}
function active(g:Game){
 const s=(g.status||"").toLowerCase(), t=(g.status_state||"").toLowerCase();
 return !g.postponed&&!/final|cancel|suspend|postpon/.test(s)&&!["final","post","completed","cancelled","canceled","suspended","postponed"].includes(t)&&(["live","in","in_progress","inprogress"].includes(t)||(Number.isInteger(g.period)&&g.period>0&&(clock(g.time,g.period)!==null||breakLabel(g)!==null)));
}
function rate(g:Game){
 const p=g.period,paused=breakLabel(g),c=paused?0:clock(g.time,g.period),h=g.home_team_score,a=g.visitor_team_score;
 if(!active(g)||!Number.isInteger(p)||p<1||c===null||c<0||c>(p>4?300:720)||!Number.isInteger(h)||!Number.isInteger(a)||Math.min(h,a)<0)return null;
 const margin=Math.abs(h-a),elapsed=p>4?1:(p-1+(720-c)/720)/4;
 let score=.65*clamp(100-100*margin/(10+20*(1-elapsed)))+.35*(25+75*elapsed**2);
 if(p<4)score=Math.min(score,78);
 if(p>=4&&margin>=20)score=Math.min(score,20);
 if(p>=4&&c<=120&&margin<=3)score=Math.max(score,95);
 else if(p>=4&&c<=300&&margin<=5)score=Math.max(score,85);
 if(p>4&&margin<=5)score=Math.max(score,90);
 const reasons:string[]=[];
 if(p>4)reasons.push("Overtime");else if(p===4&&c<=120)reasons.push("Final two minutes");else if(p===4&&c<=300)reasons.push("Late fourth quarter");
 if(margin<=3)reasons.push("One-possession game");else if(margin<=6)reasons.push("Two-possession game");
 if(paused)reasons.unshift(paused);
 if(!reasons.length)reasons.push("Game in progress");
 return {game_id:g.id,matchup:g.visitor_team.abbreviation+" @ "+g.home_team.abbreviation,score:Math.round(clamp(score)*10)/10,period:p,clock:paused||g.time,home_score:h,away_score:a,reasons,critical:!paused&&p>=4&&c<=120&&margin<=3,paused:!!paused};
}
function day(d:Date){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);}
function snapshot(games:Game[],now:Date,profile:unknown="trial"){
 const activeDelay=profile==="goat"?5:15;
 const live=games.filter(active), rankings=live.map(rate).filter(x=>x!==null).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 const upcoming=games.filter(g=>!g.postponed&&!active(g)&&! /final|cancel|suspend|postpon/i.test(g.status||"")).map(g=>Date.parse(g.datetime||"")).filter(t=>t>now.getTime());
 const nearest=upcoming.length?Math.min(...upcoming)-now.getTime():Infinity;
 const delay=live.length?(live.every(g=>breakLabel(g)==="Halftime")?30:activeDelay):nearest<120000?15:nearest<3600000?60:300;
 return {delay,payload:{schema:1,model:"live-v0.2",observed_at:now.toISOString(),live_games:live.length,unscorable:live.length-rankings.length,rankings,next_poll_seconds:delay}};
}
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY"),base=env("SUPABASE_URL");
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});
 if(!r.ok)throw Error("database RPC failed");
 return await r.json();
}
// Read last published ratings only during breaks; this makes no provider request.
async function previousRatings(){
 const key=env("SUPABASE_SERVICE_ROLE_KEY"),base=env("SUPABASE_URL");
 const r=await fetch(base+"/rest/v1/hoop_feed?kind=eq.live&select=observed_at,payload",{headers:{apikey:key,Authorization:"Bearer "+key},signal:AbortSignal.timeout(2500)});
 if(!r.ok)return [];
 const rows=await r.json(),prev=rows?.[0];
 if(!prev||!Array.isArray(prev.payload?.rankings)||Date.now()-Date.parse(prev.observed_at)>20*60*1000||Date.parse(prev.observed_at)>Date.now()+5000)return [];
 return prev.payload.rankings;
}
type HoldRow={game_id:number;matchup:string;score:number;period:number;clock:string;home_score:number;away_score:number;reasons:string[];critical:boolean;paused?:boolean;explanations?:unknown};
function retainBreakRatings<T extends HoldRow>(rows:T[],previous:HoldRow[]):T[]{
 return rows.map(row=>{
  if(!row.paused)return row;
  const prior=previous.find(p=>p.game_id===row.game_id&&p.period===row.period&&p.home_score===row.home_score&&p.away_score===row.away_score&&Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Array.isArray(p.reasons)&&p.reasons.every(x=>typeof x==="string"));
  if(!prior)return row;
  const reasons=[...new Set([row.clock,...row.reasons.filter(r=>! /^(?:One-possession game|Two-possession game|Game in progress|Final two minutes|Late fourth quarter|Overtime|Halftime|Awaiting final|Overtime pending|End of Q[1-3])$/i.test(r)),...prior.reasons.filter(r=>!["Halftime","Overtime pending","Awaiting final"].includes(r)&&!/^End of Q[1-3]$/.test(r))])];
  // Held explanations and score describe the last active situation, not new play.
  return {...row,score:prior.score,reasons,critical:false,explanations:prior.explanations};
 }).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
}
export {clock,active,rate,snapshot,breakLabel,retainBreakRatings};
if(import.meta.main)Deno.serve(async(req)=>{
 const secret=env("HOOP_COLLECTOR_SECRET");
 if(req.method!=="POST")return response(405,{error:"method"});
 if(!secret||req.headers.get("x-collector-secret")!==secret)return response(401,{error:"unauthorized"});
 if(!env("BALLDONTLIE_API_KEY")||!env("SUPABASE_SERVICE_ROLE_KEY")||!env("SUPABASE_URL"))return response(503,{error:"configuration"});
 const token=crypto.randomUUID();
 try{
  if(await rpc("hoop_claim",{p_token:token})!==true)return response(200,{status:"skipped"});
 }catch{return response(503,{error:"claim failed"});}
 try{
  const context=await rpc("hoop_context",{p_token:token});
  if(!context||typeof context.history!=="object"||context.history===null)throw Error("lease context unavailable");
  const now=new Date(),u=new URL("https://api.balldontlie.io/v1/games");
  // Include yesterday to cover games finishing after Eastern midnight.
  u.searchParams.append("dates[]",day(new Date(now.getTime()-86400000)));
  u.searchParams.append("dates[]",day(now));u.searchParams.set("per_page","100");
  const r=await fetch(u,{headers:{Authorization:env("BALLDONTLIE_API_KEY")},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("upstream failed");
  const j=await r.json();
  if(!Array.isArray(j.data)||j.meta?.next_cursor!=null||new Set(j.data.map((g:Game)=>g.id)).size!==j.data.length||j.data.some((g:Game)=>!Number.isInteger(g.id)||typeof g.home_team?.abbreviation!=="string"||typeof g.visitor_team?.abbreviation!=="string"))throw Error("invalid slate");
  const observed=new Date(),s=snapshot(j.data,observed,context.profile);
  const m=momentum(s.payload.rankings.filter(r=>!r.paused),context.history as History,observed.getTime()/1000,clock);
  let payload=context.enabled===true?{...s.payload,model:"live-v0.3",rankings:[...m.rankings,...s.payload.rankings.filter(r=>r.paused)].sort((a,b)=>b.score-a.score||a.game_id-b.game_id)}:s.payload;
  let editorial:ReturnType<typeof editorialEvents>=[];
  let leaderboard:ReturnType<typeof playerLeaderboard>=[];
  let shadowPlayers:import("./player_collection.ts").History={};
  // Optional data cannot interrupt the base score feed.
  if(context.profile==="goat"){
   const [players,plays]=await Promise.allSettled([rpc("hoop_player_history_read",{}),rpc("hoop_play_history_read",{})]);
   const safe=(r:PromiseSettledResult<any>)=>r.status==="fulfilled"&&r.value&&typeof r.value==="object"&&!Array.isArray(r.value)?r.value:{};
   try{payload={...s.payload,model:"live-v0.6-player-floor",rankings:combinedRankings(s.payload.rankings,context.enabled===true?m.rankings:[],safe(players),safe(plays),Date.now()/1000,true,true)};}catch{/* preserve base score feed */}
   shadowPlayers=safe(players);
   try{leaderboard=playerLeaderboard(s.payload.rankings,shadowPlayers,Date.now()/1000);}catch{/* optional player leaderboard */}
   try{editorial=editorialEvents(payload.rankings,safe(players),Date.now()/1000);}catch{/* editorial is optional */}
  }
  if(s.payload.rankings.some(r=>r.paused)){
   let previous:HoldRow[]=[];
   try{previous=await previousRatings()}catch{/* retain valid boundary score if prior unavailable */}
   payload={...payload,rankings:retainBreakRatings(payload.rankings,previous)};
  }
  const identity=j.data.filter((g:any)=>active(g)&&Number.isSafeInteger(g.id)&&typeof g.date==="string"&&Number.isSafeInteger(g.home_team?.id)&&Number.isSafeInteger(g.visitor_team?.id)&&Number.isSafeInteger(g.period)&&Number.isSafeInteger(g.home_team_score)&&Number.isSafeInteger(g.visitor_team_score)).map((g:any)=>({id:g.id,date:g.date,period:g.period,home_team:{id:g.home_team.id},visitor_team:{id:g.visitor_team.id},home_team_score:g.home_team_score,visitor_team_score:g.visitor_team_score}));
  if(await rpc("hoop_finish_v3",{p_token:token,p_observed:observed.toISOString(),p_payload:{...payload,player_leaderboard:leaderboard},p_delay:s.delay,p_ok:true,p_history:m.history,p_identity:identity})!==true)return response(409,{error:"lease expired"});
  if(editorial.length){try{await rpc("hoop_editorial_ingest",{p_observed:observed.toISOString(),p_events:editorial});}catch{console.warn("editorial ingest unavailable");}}
  if(context.profile==="goat"&&s.payload.rankings.length&&Object.keys(shadowPlayers).length){try{await runPredictiveShadow(s.payload.rankings,shadowPlayers,rpc,()=>Date.now()/1000);}catch{console.warn("predictive shadow unavailable");}}
  return response(200,{status:"published",count:s.payload.rankings.length});
 }catch{
  try{await rpc("hoop_finish_v3",{p_token:token,p_observed:new Date().toISOString(),p_payload:null,p_delay:60,p_ok:false,p_history:{},p_identity:[]});}catch{/* lease expires */}
  return response(503,{error:"collection failed"});
 }
});
