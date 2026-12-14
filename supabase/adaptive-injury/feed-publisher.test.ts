import {validateRefresh,validate,handle} from "./feed-publisher.ts";
function assert(ok:unknown,message="assertion failed"){if(!ok)throw new Error(message);}
const now=Date.parse("2026-12-14T20:00:00Z");
const at=new Date(now-7200000).toISOString();
const obs=new Date(now-1000).toISOString();
function player(id:number,team:string,status="not_listed"){
 const f=status==="out"?0:1;
 return {player_id:id,name:"Example "+id,team,status,production:30,availability_factor:f,weighted_production:30*f,marginal_rating_loss:f?0:4};
}
function pair(){
 const row={game_id:1,matchup:"BOS @ NYK",tipoff:"2026-12-15T00:00:00Z",score:60,coverage_weight:100,
 components:{competitive:80,quality:70,form:50,close_tendency:50,star_availability:60,market_competitiveness:70,pace_proxy:60},
 injury_observed_at:at,injury_notes:[{name:"Example 1",team:"BOS",status:"out",source:"BALLDONTLIE injury feed",observed_at:at,game_specific:false}],
 star_attribution:{component_score:60,combined_rating_loss:4,players:[player(1,"BOS","out"),player(2,"BOS"),player(3,"NYK"),player(4,"NYK")]}};
 const before={schema:1,date:"2026-12-14",captured_at:at,model:"v0.4",complete_remaining_slate:true,predictions:[row]};
 const after=structuredClone(before);const r=after.predictions[0];r.injury_observed_at=obs;r.injury_notes=[];r.star_attribution.players[0]=player(1,"BOS","available");r.star_attribution.component_score=80;r.star_attribution.combined_rating_loss=0;r.components.star_availability=80;r.score=64;
 return {before,after};
}
Deno.test("refresh accepts exact availability change, regular publisher rejects post-capture observation",()=>{
 const {before,after}=pair();assert(validate("pregame",before,now));assert(validateRefresh(before,after,now));assert(!validate("pregame",after,now));
});
Deno.test("reject immutable or invalid changes",()=>{
 for(const change of [
 (p:any)=>p.predictions[0].components.quality=71,
 (p:any)=>p.predictions[0].score=99,
 (p:any)=>p.predictions[0].star_attribution.players[0].name="Changed name",
 (p:any)=>p.predictions[0].star_attribution.players[0].status="not_listed",
 (p:any)=>p.predictions[0].injury_observed_at=at,
 (p:any)=>p.predictions[0].injury_observed_at=new Date(now+60000).toISOString(),
 (p:any)=>p.captured_at=obs,
 (p:any)=>p.predictions.push(structuredClone(p.predictions[0]))
 ]){
 const {before,after}=pair();change(after);assert(!validateRefresh(before,after,now));
 }
});
Deno.test("repeated refresh accepts original capture timestamp",()=>{
 const {before,after}=pair();const next=structuredClone(after);next.predictions[0].injury_observed_at=new Date(now).toISOString();assert(validateRefresh(after,next,now));assert(!validateRefresh(after,after,now));
});
Deno.test("dry run and disabled writes never call database; authorized write calls only scoped RPC",async()=>{
 const secret="test-secret-012345678901234567890123456789";
 const {before,after}=pair();
 const req=(dry_run:boolean,provided=secret)=>new Request("https://example.test",{method:"POST",headers:{"x-publish-secret":provided},body:JSON.stringify({injury_refresh:{expected:before,updated:after},dry_run})});
 const env=(k:string)=>k==="HOOP_PUBLISH_SECRET"?secret:"";
 const deny=async()=>{throw new Error("unexpected database request");};
 assert((await handle(req(true),env,deny,now)).status===200);
 assert((await handle(req(false),env,deny,now)).status===403);
 assert((await handle(req(true,"wrong"),env,deny,now)).status===401);
 const enabled=(k:string)=>({...{"HOOP_INJURY_WRITES":"true","SUPABASE_URL":"https://example.test","SUPABASE_SERVICE_ROLE_KEY":"mock"}} as Record<string,string>)[k]||env(k);
 let calls=0;
 const send=async(input:RequestInfo|URL,init?:RequestInit)=>{calls++;assert(String(input).endsWith("/rest/v1/rpc/hoop_publish_injury_refresh"));assert(init?.method==="POST");return Response.json("conflict");};
 assert((await handle(req(false),enabled,send,now)).status===409);assert(calls===1);
});

Deno.test("premium attribution accepted and legacy interpretation rejected",()=>{
 const {before,after}=pair();
 const normalize=(raw:number)=>{const x=raw/1.5673282791386365;return x<=90?x:90-10*Math.expm1(-(x-90)/10);};
 for(const feed of [before,after]){
  feed.model="v0.4-star-v2";
  const r=feed.predictions[0],a=r.star_attribution;
  a.players[0].production=45;
  const v=30*Math.pow(1.5,1.7);
  const raw=90+v*a.players[0].availability_factor;
  const current=normalize(raw);
  a.players[0].weighted_production=Math.round(v*a.players[0].availability_factor*10000)/10000;
  a.players[0].marginal_rating_loss=Math.round((normalize(90+v)-current)*20)/100;
  a.combined_rating_loss=a.players[0].marginal_rating_loss;
  a.component_score=r.components.star_availability=Math.round(current*10)/10;
  r.score=Math.round((48+current*.2)*10)/10;
 }
 assert(validate("pregame",before,now));
 assert(validateRefresh(before,after,now));
 const wrong=structuredClone(before);wrong.model="v0.4";assert(!validate("pregame",wrong,now));
 const corrupt=structuredClone(after);corrupt.predictions[0].star_attribution.players[0].weighted_production=45;assert(!validateRefresh(before,corrupt,now));
 const changed=structuredClone(after);changed.model="v0.4";assert(!validateRefresh(before,changed,now));
});
