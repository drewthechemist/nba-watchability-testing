import {joinFinals} from "./player_forecast_final_join.ts";
const rows=Array.from({length:10},(_,i)=>({game:{id:1,date:"2026-12-19"},player:{id:i+1},team:{id:i<5?1:2},pts:i+10}));
const cache={version:1,through:"2026-12-19",rows};
Deno.test("certified final joins exact player and game identities",()=>{const r=joinFinals(cache,[1],[1]);if(r.finals.length!==10||r.finals[0].points!==10||r.dates["1"]!=="2026-12-19")throw Error("join");});
Deno.test("historical presence alone cannot certify final",()=>{const r=joinFinals(cache,[1,2],[]);if(r.finals.length||r.excluded.length!==2)throw Error("certification");});
Deno.test("incomplete final team rejected",()=>{if(joinFinals({...cache,rows:rows.slice(1)},[1],[1]).finals.length)throw Error("coverage");});
Deno.test("duplicate final fails closed",()=>{let failed=false;try{joinFinals({...cache,rows:[...rows,rows[0]]},[1],[1])}catch{failed=true}if(!failed)throw Error("duplicate");});
