import {categoryForecast,categoryTarget} from "./player_forecast_category.ts";
const b={points_per_game:20,rebounds_per_game:6,assists_per_game:5,minutes_per_game:32,games:20};
const rows=Array.from({length:5},(_,i)=>({game_id:1,player_id:3,team_id:8,at:100+i*60,period:2,points:10,minutes:12+i,assists:3+i,rebounds:4+i}));
Deno.test("individualized targets and independent category projections",()=>{const r=categoryForecast(rows,b,340,"rebounds"),a=categoryForecast(rows,b,340,"assists");if(categoryTarget(b,"rebounds")!==10||categoryTarget(b,"assists")!==9||!r||!a||r.target!==10||a.target!==9)throw Error(JSON.stringify({r,a}));});
Deno.test("weak unrelated scoring does not prevent category forecast",()=>{if(!categoryForecast(rows.map(x=>({...x,points:0})),b,340,"rebounds"))throw Error("scoring dependency");});
Deno.test("completed target, stale and regressing observations rejected",()=>{if(categoryForecast(rows.map(x=>({...x,rebounds:10})),b,340,"rebounds")||categoryForecast(rows,b,500,"assists")||categoryForecast([...rows.slice(0,-1),{...rows[4],assists:0}],b,340,"assists"))throw Error("invalid");});
Deno.test("insufficient history or low baseline rejected",()=>{if(categoryForecast(rows,{...b,games:9},340,"rebounds")||categoryForecast(rows,{...b,assists_per_game:2},340,"assists"))throw Error("baseline");});
