import {evaluateWatch} from "./excitement_watch_value.ts";
const w={game_id:1,at:100,category:"points",shortfall:2};
const frame=(at:number,critical=false)=>({at,signals:[],games:[1,2].map(game_id=>({game_id,rating:game_id===1?86:75,paused:false,observed_at:at,critical:critical&&game_id===2}))});
const frames=[100,130,160,190].map(x=>frame(x));
Deno.test("near miss can deliver a sustained advantage",()=>{
 const r=evaluateWatch(frames,w);
 if(r.mean_advantage!==11||r.hot!==90||r.outcome!=="near"||r.tier!=="Tune In Now")throw Error(JSON.stringify(r));
});
Deno.test("protect competing finishes",()=>{if(evaluateWatch([frame(100,true)],w).tier!=="Milestone Watch")throw Error();});
Deno.test("future games cannot trigger a switch",()=>{if(evaluateWatch(frames.slice(1),w).rival!==null)throw Error();});
Deno.test("stale observations expire",()=>{const r=evaluateWatch([frame(100),frame(250)],w);if(r.covered!==30||r.mean_advantage!==null)throw Error();});
Deno.test("outcome does not influence tier",()=>{if(evaluateWatch(frames,{...w,shortfall:0}).tier!==evaluateWatch(frames,w).tier)throw Error();});
