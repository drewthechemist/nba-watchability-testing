import {clutchWatch} from "./excitement_clutch.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=Array.from({length:3},(_,i)=>({game_id:1,at:100+i*35,elapsed:2420+i*35,rating:70,home:100+i*2,away:96+i*2,period:4,paused:false}));
Deno.test("sustained close game produces pre-clutch watch",()=>{const r=clutchWatch(rows,175);if(!r||r.reason!=="sustained_close_game"||r.horizon_seconds!==210)throw Error(JSON.stringify(r));});
Deno.test("closing margin produces pre-clutch watch",()=>{const a=rows.map((s,i)=>({...s,home:100+i*2,away:90+i*4}));const r=clutchWatch(a,175);if(!r||r.reason!=="closing_margin")throw Error(JSON.stringify(r));});
Deno.test("reject stale, paused, cross-game, score rollback and discontinuity",()=>{if(clutchWatch(rows,201))throw Error("stale");for(const patch of [{paused:true},{game_id:2},{home:99},{at:190},{elapsed:2399},{period:3}])if(clutchWatch([...rows.slice(0,2),{...rows[2],...patch}],195))throw Error(JSON.stringify(patch));});
Deno.test("reject already in clutch window, distant window and widening margins",()=>{for(const a of [rows.map(s=>({...s,elapsed:s.elapsed+100})),rows.map(s=>({...s,elapsed:s.elapsed-200})),rows.map((s,i)=>({...s,home:100+i*5}))])if(clutchWatch(a,175))throw Error("false watch");});
