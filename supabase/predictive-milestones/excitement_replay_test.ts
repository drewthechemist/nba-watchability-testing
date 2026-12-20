import {replayExcitement} from "./excitement_replay.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=[60,67,74].map((rating,i)=>({game_id:1,at:100+i*35,elapsed:2420+i*35,rating,home:100+i*2,away:90+i*4,period:4,paused:false}));
Deno.test("chronological replay emits forecasts only after sufficient history",()=>{const r=replayExcitement(rows.slice().reverse());if(r.accepted!==3||r.forecasts.length!==2||r.forecasts.some(f=>f.at!==170))throw Error(JSON.stringify(r));});
Deno.test("future samples cannot change preceding forecasts",()=>{const a=replayExcitement(rows),b=replayExcitement([...rows,{...rows[2],at:200,elapsed:2520,rating:85,home:110,away:108}]);if(JSON.stringify(a.forecasts)!==JSON.stringify(b.forecasts.filter(f=>f.at<=170)))throw Error("future leakage");});
Deno.test("duplicate observations reset history",()=>{const r=replayExcitement([...rows,rows[1]]);if(r.duplicates!==2||r.forecasts.length)throw Error(JSON.stringify(r));});
Deno.test("isolated games cannot combine histories",()=>{const r=replayExcitement(rows.map((s,i)=>({...s,game_id:i+1})));if(r.forecasts.length||r.accepted!==3)throw Error(JSON.stringify(r));});
Deno.test("period changes and gaps reset history",()=>{for(const last of [{...rows[2],at:230},{...rows[2],period:3,elapsed:2000}])if(replayExcitement([...rows.slice(0,2),last]).forecasts.length)throw Error("continuity");});
