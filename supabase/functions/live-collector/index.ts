import { momentum, type History } from "./momentum.ts";
import {combinedRankings} from "./combined_rankings.ts";
import {clockContinuity, type RatingMemory, type PausedGame} from "./clock_continuity.ts";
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
function active(g:Game){
 const s=(g.status||"").toLowerCase(), t=(g.status_state||"").toLowerCase();
 return !g.postponed&&!/final|cancel|suspend|postpon/.test(s)&&!["final","post","completed","cancelled","canceled","suspended","postponed"].includes(t)&&(["live","in","in_progress","inprogress"].includes(t)||(Number.isInteger(g.period)&&g.period>0&&(clock(g.time,g.period)!==null||s.includes("halftime")||/^(in progress|live|end of (?:1st|2nd|3rd|4th)(?: quarter)?)$/.test(s)||/^(half|halftime)$/i.test(g.time||""))));
}
function rate(g:Game){
 const p=g.period,c=clock(g.time,g.period),h=g.home_team_score,a=g.visitor_team_score;
 if(!active(g)||!Number.isInteger(p)||p<1||c===null||c<=0||c>(p>4?300:720)||!Number.isInteger(h)||!Number.isInteger(a)||Math.min(h,a)<0||/halftime/i.test(g.status||""))return null;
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
 if(!reasons.length)reasons.push("Game in progress");
 return {game_id:g.id,matchup:g.visitor_team.abbreviation+" @ "+g.home_team.abbreviation,score:Math.round(clamp(score)*10)/10,period:p,clock:g.time,home_score:h,away_score:a,reasons,critical:p>=4&&c<=120&&margin<=3};
}
function day(d:Date){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);}
function snapshot(games:Game[],now:Date,profile:unknown="trial"){
 const activeDelay=profile==="goat"?5:15;
 const live=games.filter(active), rankings=live.map(rate).filter(x=>x!==null).sort((a,b)=>b.score-a.score||a.game_id-b.game_id);
 const upcoming=games.filter(g=>!g.postponed&&!active(g)&&! /final|cancel|suspend|postpon/i.test(g.status||"")).map(g=>Date.parse(g.datetime||"")).filter(t=>t>now.getTime());
 const nearest=upcoming.length?Math.min(...upcoming)-now.getTime():Infinity;
 const delay=live.length?(live.every(g=>/halftime/i.test(g.status||"")||/^half(?:time)?$/i.test(g.time||""))?60:activeDelay):nearest<120000?15:nearest<3600000?60:300;
 return {delay,payload:{schema:1,model:"live-v0.2",observed_at:now.toISOString(),live_games:live.length,unscorable:live.length-rankings.length,rankings,next_poll_seconds:delay}};
}
async function rpc(name:string,body:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY"),base=env("SUPABASE_URL");
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});
 if(!r.ok)throw Error("database RPC failed");
 return await r.json();
}
export {clock,active,rate,snapshot};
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
  const m=momentum(s.payload.rankings,context.history as History,observed.getTime()/1000,clock);
  let payload:typeof s.payload & {paused_games?:PausedGame[]}=context.enabled===true?{...s.payload,model:"live-v0.3",rankings:m.rankings}:s.payload;
  // Optional data cannot interrupt the base score feed.
  if(context.profile==="goat"){
   const [players,plays]=await Promise.allSettled([rpc("hoop_player_history_read",{}),rpc("hoop_play_history_read",{})]);
   const safe=(r:PromiseSettledResult<any>)=>r.status==="fulfilled"&&r.value&&typeof r.value==="object"&&!Array.isArray(r.value)?r.value:{};
   try{payload={...s.payload,model:"live-v0.5",rankings:combinedRankings(s.payload.rankings,context.enabled===true?m.rankings:[],safe(players),safe(plays),Date.now()/1000)};}catch{/* preserve base score feed */}
  }
  // Optional display-only continuity from the previous published snapshot; no provider call.
  if(context.previous_live && typeof context.previous_live==="object"){
   try{
    const prior=context.previous_live;
    const memory:RatingMemory={};
    const at=Date.parse(prior.observed_at)/1000;
    if(Number.isFinite(at)&&at<=observed.getTime()/1000){
     for(const r of Array.isArray(prior.rankings)?prior.rankings:[])memory[String(r.game_id)]={score:r.score,at};
     for(const p of Array.isArray(prior.paused_games)?prior.paused_games:[])if(p.last_rating!==null&&p.last_rating_at!==null&&!memory[String(p.game_id)])memory[String(p.game_id)]={score:p.last_rating,at:p.last_rating_at};
    }
    const continuity=clockContinuity(j.data.filter(active),payload.rankings,memory,observed.getTime()/1000,clock);
    payload={...payload,paused_games:continuity.paused_games};
   }catch{/* preserve current score feed if optional continuity fails */}
  }
  const identity=j.data.filter((g:any)=>active(g)&&Number.isSafeInteger(g.id)&&typeof g.date==="string"&&Number.isSafeInteger(g.home_team?.id)&&Number.isSafeInteger(g.visitor_team?.id)&&Number.isSafeInteger(g.period)&&Number.isSafeInteger(g.home_team_score)&&Number.isSafeInteger(g.visitor_team_score)).map((g:any)=>({id:g.id,date:g.date,period:g.period,home_team:{id:g.home_team.id},visitor_team:{id:g.visitor_team.id},home_team_score:g.home_team_score,visitor_team_score:g.visitor_team_score}));
  if(await rpc("hoop_finish_v3",{p_token:token,p_observed:observed.toISOString(),p_payload:payload,p_delay:s.delay,p_ok:true,p_history:m.history,p_identity:identity})!==true)return response(409,{error:"lease expired"});
  return response(200,{status:"published",count:s.payload.rankings.length});
 }catch{
  try{await rpc("hoop_finish_v3",{p_token:token,p_observed:new Date().toISOString(),p_payload:null,p_delay:60,p_ok:false,p_history:{},p_identity:[]});}catch{/* lease expires */}
  return response(503,{error:"collection failed"});
 }
});
