import {handle} from "./predictive_outcome_gateway.ts";
const secret="synthetic-secret-for-local-test-only-12345";
const now=Date.parse("2026-12-18T21:00:00Z");
const env=(k:string)=>({HOOP_PUBLISH_SECRET:secret,SUPABASE_SERVICE_ROLE_KEY:"fixture",SUPABASE_URL:"https://fixture.invalid"} as Record<string,string>)[k]||"";
let calls=0;
const send=async(input:RequestInfo|URL,init?:RequestInit)=>{calls++;const u=String(input);if(u.endsWith("hoop_predictive_outcome_context"))return Response.json([{game_id:1,observed:true,players:[2]}]);if(u.endsWith("hoop_predictive_outcome_ingest"))return Response.json(JSON.parse(String(init?.body)).p_games.length);throw Error("unexpected rpc")};
const invoke=(b:unknown,s=secret)=>handle(new Request("https://fixture.invalid",{method:"POST",headers:{"x-publish-secret":s},body:JSON.stringify(b)}),env,send,now);
function check(v:boolean){if(!v)throw Error("assertion failed")}
Deno.test("authorization, dry run, context and ingestion",async()=>{
 const p={game_id:1,date:"2026-12-17",player_count:20,outcomes:[{player_id:2,final_points:51}],missing_alerted_players:[]};
 check((await invoke({predictive_context:true,dry_run:false},"wrong")).status===401);
 check((await invoke({predictive_outcomes:[p],dry_run:true})).status===200);
 check(calls===0);
 const ctx=await invoke({predictive_context:true,dry_run:false});check(ctx.status===200);check((await ctx.json()).games[0].game_id===1);
 const result=await invoke({predictive_outcomes:[p],dry_run:false});check(result.status===200);check((await result.json()).games===1);
 for(const bad of [{...p,date:"2026-12-18"},{...p,outcomes:[...p.outcomes,...p.outcomes]},{...p,missing_alerted_players:[2]},{...p,outcomes:[{player_id:2,final_points:-1}]}])check((await invoke({predictive_outcomes:[bad],dry_run:false})).status===400);
 check(calls===2);
});
Deno.test("existing publishing path remains available",async()=>{
 const p={schema:1,date:"2026-12-18",captured_at:new Date(now).toISOString(),model:"v0.4",complete_remaining_slate:false,predictions:[]};
 const q={schema:1,captured_at:p.captured_at,model:"replay-v0.1",predictions:[]};
 check((await invoke({pregame:p,replay:q,dry_run:true})).status===200);
});
