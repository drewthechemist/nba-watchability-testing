import {comebackWatch} from "./excitement_comeback.ts";
import type {ExcitementSample} from "./excitement_trajectory.ts";
const rows:ExcitementSample[]=[0,1,2].map(i=>({game_id:1,at:100+i*35,elapsed:2300+i*35,rating:60+i*5,home:100+i*2,away:82+i*7,period:4,paused:false}));
Deno.test("detect a sustained narrowing deficit",()=>{const r=comebackWatch(rows,175);if(!r||r.trailing_team!=="away"||r.initial_deficit!==18||r.current_deficit!==8||r.margin_closed!==10)throw Error(JSON.stringify(r));});
Deno.test("reject stale and interrupted samples",()=>{if(comebackWatch(rows,201)||comebackWatch([...rows.slice(0,2),{...rows[2],paused:true}],175)||comebackWatch([...rows.slice(0,2),{...rows[2],at:200}],205))throw Error("bad continuity");});
Deno.test("reject insufficient initial deficit and completed comeback",()=>{if(comebackWatch(rows.map(s=>({...s,away:s.away+5})),175)||comebackWatch([...rows.slice(0,2),{...rows[2],away:105}],175))throw Error("false comeback");});
Deno.test("reject reversal of trailing-team identity",()=>{const a=[{...rows[0],away:101}, {...rows[1],home:115,away:102},{...rows[2],home:117,away:109}];if(comebackWatch(a,175))throw Error("identity reversal");});
