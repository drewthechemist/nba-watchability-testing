import {unifiedWatch,rankWatches} from "./excitement_unified.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=[60,67,74].map((rating,i)=>({game_id:1,at:100+i*35,elapsed:2420+i*35,rating,home:100+i*2,away:90+i*4,period:4,paused:false}));
Deno.test("overlapping clutch and trajectory signals produce one recommendation",()=>{const r=unifiedWatch(rows,175);if(!r||r.primary!=="clutch_finish_watch"||r.signals.length!==2||r.calibrated!==false||r.visibility!=="private")throw Error(JSON.stringify(r));});
Deno.test("duplicate game histories fail closed",()=>{if(rankWatches([rows,rows],175).length)throw Error("duplicate game");});
Deno.test("rank ties deterministically without changing input",()=>{const other=rows.map(s=>({...s,game_id:2}));const r=rankWatches([other,rows],175);if(r.map(x=>x.game_id).join()!=="1,2"||rows[2].rating!==74)throw Error(JSON.stringify(r));});
Deno.test("stale histories produce no watch",()=>{if(unifiedWatch(rows,201))throw Error("stale");});
