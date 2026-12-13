import {test} from "node:test";
import assert from "node:assert/strict";
import {handle,validate} from "./index.ts";
const now=Date.parse("2026-12-13T15:00:00Z");
const captured_at=new Date(now).toISOString();
const secret="test-only-secret-not-for-production-123";
const pair=()=>({dry_run:true,pregame:{schema:1,date:"2026-12-13",captured_at,model:"v0.4",complete_remaining_slate:true,predictions:[{game_id:1,matchup:"ATL @ POR",score:75,coverage_weight:55,tipoff:"2026-12-14T01:00:00Z",components:{competitive:80,quality:70,form:50,close_tendency:50},injury_notes:[],injury_observed_at:captured_at}]},replay:{schema:1,model:"replay-v0.1",captured_at,predictions:[{game_id:2,matchup:"CLE @ BOS",date:"2026-12-12",score:81,coverage_weight:100}]}});
const request=(b:unknown,key=secret)=>new Request("https://example.test",{method:"POST",headers:{"x-publish-secret":key},body:JSON.stringify(b)});
const env=(k:string)=>k==="HOOP_PUBLISH_SECRET"?secret:"";
const noNetwork=async()=>{throw Error("unexpected network");};
test("authenticated dry run and write gate",async()=>{
 const b=pair();
 assert.equal((await handle(request(b,"incorrect"),env,noNetwork,now)).status,401);
 const r=await handle(request(b),env,noNetwork,now);
 assert.equal(r.status,200);assert.equal((await r.json()).status,"validated");
 b.dry_run=false;
 assert.equal((await handle(request(b),env,noNetwork,now)).status,403);
 assert.equal((await handle(request(b),()=>"",noNetwork,now)).status,401);
});
test("reject malformed, stale, live and spoiler fields",async()=>{
 for(const change of [(b:any)=>b.live={},(b:any)=>b.replay.predictions[0].home_score=100,(b:any)=>b.pregame.complete_remaining_slate=false,(b:any)=>b.replay.captured_at="2026-12-13T14:59:00Z",(b:any)=>b.pregame.predictions[0].score=101]){
  const b=pair();change(b);
  assert.equal((await handle(request(b),env,noNetwork,now)).status,400);
 }
 assert.equal(validate("live",pair().pregame,now),false);
 assert.equal(validate("pregame",pair().pregame,now+86400000),false);
});
test("only permitted RPC receives authenticated valid pair",async()=>{
 const b=pair();b.dry_run=false;let calls=0;
 const e=(k:string)=>({HOOP_PUBLISH_SECRET:secret,HOOP_PUBLISH_WRITES:"true",SUPABASE_URL:"https://example.test",SUPABASE_SERVICE_ROLE_KEY:"test-role"} as Record<string,string>)[k]||"";
 const send=async(url:any,init:any)=>{calls++;assert.equal(url,"https://example.test/rest/v1/rpc/hoop_publish_pair");assert.deepEqual(JSON.parse(init.body),{p_pregame:b.pregame,p_replay:b.replay});return Response.json({pregame_updated:1,replay_updated:1});};
 const r=await handle(request(b),e,send,now);assert.equal(r.status,200);assert.equal(calls,1);
});

test("operating plans require separate write authorization and exact contract",async()=>{
 const b={dry_run:true,operating_plan:{schema:1,service_date:"2026-12-13",observed_at:captured_at,first_tip:"2026-12-13T20:00:00Z",last_tip:"2026-12-14T01:00:00Z",game_count:2}};
 assert.equal((await handle(request(b,"incorrect"),env,noNetwork,now)).status,401);
 assert.equal((await handle(request(b),env,noNetwork,now)).status,200);
 b.dry_run=false;
 assert.equal((await handle(request(b),env,noNetwork,now)).status,403);
 const e=(k:string)=>({HOOP_PUBLISH_SECRET:secret,HOOP_PLAN_WRITES:"true",SUPABASE_URL:"https://example.test",SUPABASE_SERVICE_ROLE_KEY:"test-role"} as Record<string,string>)[k]||"";
 let calls=0;
 const send=async(url:any,init:any)=>{calls++;assert.equal(url,"https://example.test/rest/v1/rpc/hoop_publish_operating_plan");assert.equal(JSON.parse(init.body).p_count,2);return Response.json("published");};
 assert.equal((await handle(request(b),e,send,now)).status,200);assert.equal(calls,1);
 b.operating_plan.game_count=0;
 assert.equal((await handle(request(b),e,noNetwork,now)).status,400);
});

test("optional star attribution validates arithmetic and rejects replay leakage",()=>{
 const b:any=pair(),r=b.pregame.predictions[0];r.coverage_weight=100;r.components.star_availability=40;
 r.star_attribution={component_score:40,combined_rating_loss:4,players:[30,20,25,15].map((v,i)=>({player_id:i+1,name:"Example "+i,team:i<2?"ATL":"POR",status:i===0?"out":"not_listed",production:v,availability_factor:i===0?0:1,weighted_production:i===0?0:v,marginal_rating_loss:i===0?4:0}))};
 assert.equal(validate("pregame",b.pregame,now),true);
 const bad=structuredClone(b);bad.pregame.predictions[0].star_attribution.players[0].marginal_rating_loss=99;assert.equal(validate("pregame",bad.pregame,now),false);
 b.replay.predictions[0].star_attribution=r.star_attribution;assert.equal(validate("replay",b.replay,now),false);
});
