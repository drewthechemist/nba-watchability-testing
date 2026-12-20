const env=(k:string)=>Deno.env.get(k)||"";
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function equal(a:string,b:string){if(a.length<32||b.length>512)return false;const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const x=await hash(a),y=await hash(b);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply(405,{error:"method"});
 if(!await equal(env("HOOP_PUBLISH_SECRET"),req.headers.get("x-publish-secret")||""))return reply(401,{error:"unauthorized"});
 try{
 const raw=await req.text();if(raw.length>1024)return reply(413,{error:"size"});
 const b=JSON.parse(raw);
 if(typeof b.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||(b.mode!=="manifest"&&(!Number.isSafeInteger(b.game_id)||b.game_id<=0)))return reply(400,{error:"input"});
 const key=env("SUPABASE_SERVICE_ROLE_KEY");if(!key)return reply(503,{error:"unavailable"});
 const res=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+(b.mode==="manifest"?"hoop_player_backtest_manifest":b.mode==="game"?"hoop_viewing_game_archive":"hoop_player_backtest_archive"),{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(b.mode==="manifest"?{p_through:b.date}:{p_date:b.date,p_game:b.game_id}),signal:AbortSignal.timeout(15000)});
 if(!res.ok)return reply(502,{error:"archive retrieval"});
 const data=await res.json();return data?reply(200,data):reply(404,{error:"not certified"});
 }catch{return reply(500,{error:"archive operation failed"});}
});