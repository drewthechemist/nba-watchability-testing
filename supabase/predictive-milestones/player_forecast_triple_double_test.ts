import {tripleDoubleForecast} from "./player_forecast_triple_double.ts";
const base={points_per_game:25,rebounds_per_game:9,assists_per_game:9,minutes_per_game:36,games:20};
const rows=Array.from({length:5},(_,i)=>({game_id:1,player_id:3,team_id:8,at:100+i*60,period:2,points:12+i,minutes:12+i,assists:4+i,rebounds:4+i}));
Deno.test("projects all three categories before completion",()=>{const r=tripleDoubleForecast(rows,base,340,25);if(!r||r.projected.points<25||r.projected.assists<10||r.projected.rebounds<10)throw Error(JSON.stringify(r));});
Deno.test("one weak category prevents forecast",()=>{if(tripleDoubleForecast(rows.map(x=>({...x,assists:1})),{...base,assists_per_game:2},340))throw Error("weak category");});
Deno.test("stale or regressing stats rejected",()=>{if(tripleDoubleForecast(rows,base,500)||tripleDoubleForecast([...rows.slice(0,-1),{...rows[4],rebounds:0}],base,340))throw Error("invalid");});
Deno.test("completed target and inadequate historical coverage rejected",()=>{if(tripleDoubleForecast(rows.map(x=>({...x,points:25,rebounds:10,assists:10})),base,340,25)||tripleDoubleForecast(rows,{...base,games:9},340))throw Error("eligibility");});
