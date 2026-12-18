import {handler} from "../supabase/editorial-batch/workspace.ts";
Deno.test("permanent ledger suppresses drafts absent from visible history and fails closed",async()=>{
 const original=globalThis.fetch;
 const keys=["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY"];
 const saved=keys.map(k=>Deno.env.get(k));
 keys.forEach((k,i)=>Deno.env.set(k,i===0?"https://fixture.invalid":"test-only"));
 const now=new Date().toISOString();
 const id="heat:123";
 const row={game_id:123,matchup:"DAL @ PHI",clock:"Q4 7:24",score:92.1,home_score:100,away_score:98};
 let recorded=true,broken=false;
 let queries=0,writes=0;
 try{
 globalThis.fetch=async(input,init)=>{
  const url=String(input);
  const json=(x:unknown)=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
  if(url.endsWith("/auth/v1/user"))return json({id:"test-editor"});
  if(url.endsWith("/hoop_editorial_authorized"))return json(true);
  if(url.endsWith("/hoop_editorial_workspace"))return json({feeds:[{kind:"live",observed_at:now,payload:{rankings:[row]}}],alerts:[],published:[]});
  if(url.endsWith("/hoop_editorial_published_ids")){
   queries++;
   const b=JSON.parse(String(init?.body));
   if(JSON.stringify(b.p_ids)!==JSON.stringify([id]))throw Error("wrong IDs");
   return broken?new Response("unavailable",{status:503}):json(recorded?[id]:[]);
  }
  if(url.endsWith("/hoop_editorial_record_publication")){writes++;recorded=true;return json(true);}
  throw Error("unexpected request");
 };
 const req=(body?:unknown)=>handler(new Request("https://fixture.invalid",{method:body?"POST":"GET",headers:{authorization:"Bearer test-only"},...(body?{body:JSON.stringify(body)}:{})}));
 const a=await req();
 if(a.status!==200||(await a.json()).drafts.length!==0)throw Error("historical duplicate leaked");
 recorded=false;
 const b=await req();
 if(b.status!==200||(await b.json()).drafts[0]?.id!==id)throw Error("new draft suppressed");
 const post={action:"record_publication",id,confirmed:true,text:"Example"};
 if((await req(post)).status!==200||writes!==1)throw Error("record");
 if((await req(post)).status!==409||writes!==1)throw Error("duplicate write");
 if((await (await req()).json()).drafts.length!==0)throw Error("refresh leaked duplicate");
 broken=true;
 if((await req()).status!==503||queries!==6)throw Error("failed open");
 }finally{globalThis.fetch=original;keys.forEach((k,i)=>saved[i]===undefined?Deno.env.delete(k):Deno.env.set(k,saved[i]!));}
});
